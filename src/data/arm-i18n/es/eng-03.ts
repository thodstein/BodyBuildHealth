/** ARM ES словарь — партиция eng-03. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'arm-rulebook.ts (снимки WAF 2026 / Armlifting USA General Rules)':
    'arm-rulebook.ts (instantáneas WAF 2026 / Armlifting USA General Rules)',
  'arm-methodology.ts (практика/эвристика; уровни доказательности — в тексте принципов)':
    'arm-methodology.ts (práctica/heurística; niveles de evidencia — en el texto de los principios)',
  'методика ARM: arm-builder.engine.ts / arm-periodization.engine.ts':
    'metodología ARM: arm-builder.engine.ts / arm-periodization.engine.ts',
  'MEV — минимальный эффективный объём': 'MEV — volumen efectivo mínimo',
  'Нижняя граница недельных подходов, с которой начинается рост адаптации.':
    'El límite inferior de series semanales a partir del cual comienza el crecimiento de la adaptación.',
  'MEV (minimum effective volume) — минимум рабочих подходов на мышцу в неделю, ниже которого стимул считают недостаточным.':
    'MEV (minimum effective volume) — mínimo de series de trabajo por músculo a la semana, por debajo del cual el estímulo se considera insuficiente.',
  'В ARM-плане MEV двигает нижний клэмп цели и MEV-floor финализатора; значения — ориентир проекта (практика/эвристика),':
    'En el plan ARM, el MEV mueve el límite inferior del objetivo y el MEV-floor del finalizador; los valores son una referencia del proyecto (práctica/heurística),',
  'а не измеренная норма для армрестлинга.': 'y no una norma medida para el armwrestling.',
  'MAV — максимальный адаптивный объём': 'MAV — volumen adaptativo máximo',
  'Зона объёма, где стимул ещё растёт без непомерной усталости.':
    'La zona de volumen donde el estímulo aún crece sin fatiga excesiva.',
  'MAV (maximum adaptive volume) — середина шкалы объёма между MEV и MRV: ориентир, вокруг которого план собирает':
    'MAV (maximum adaptive volume) — el punto medio de la escala de volumen entre MEV y MRV: la referencia alrededor de la cual el plan reúne',
  'недельные подходы. В движке MAV — практический ориентир (эвристика), а не доказанная точка оптимума для каждого атлета.':
    'las series semanales. En el motor, el MAV es una referencia práctica (heurística), no un punto óptimo demostrado para cada atleta.',
  'MRV — максимальный восстановимый объём': 'MRV — volumen recuperable máximo',
  'Верхняя граница недельного объёма, за которой восстановление не успевает.':
    'El límite superior de volumen semanal más allá del cual la recuperación no da abasto.',
  'MRV (maximum recoverable volume) — потолок недельных подходов на мышцу, который вы восстанавливаете при текущем сне,':
    'MRV (maximum recoverable volume) — el techo de series semanales por músculo que recuperas con tu sueño actual,',
  'стрессе и питании. В плане MRV ограничивает финализатор и спецблоки; это ориентир и эвристика проекта, а не медицинский порог.':
    'estrés y alimentación. En el plan, el MRV limita el finalizador y los bloques spec; es una referencia y heurística del proyecto, no un umbral médico.',
  'Объём (рабочие сеты)': 'Volumen (series de trabajo)',
  'Сумма рабочих подходов на мышцу за неделю.': 'La suma de series de trabajo por músculo a la semana.',
  'Недельный объём считают по рабочим (не разминочным) подходам: прямой объём мышцы плюс косвенный вклад смежных движений.':
    'El volumen semanal se cuenta por series de trabajo (no de calentamiento): volumen directo del músculo más la contribución indirecta de movimientos adyacentes.',
  'В плане это основа прогрессии; разминочные подходы и активация в объём не входят.':
    'En el plan esta es la base de la progresión; las series de calentamiento y la activación no cuentan en el volumen.',
  'Эффективные сеты': 'Series efectivas',
  'Подходы, реально дающие стимул мышце (прямые и косвенные с весом).':
    'Series que realmente dan estímulo al músculo (directas e indirectas con peso).',
  'Эффективные подходы — рабочие сеты с достаточной близостью к отказу и релевантной нагрузкой; косвенные сеты учитываются':
    'Las series efectivas son series de trabajo con suficiente cercanía al fallo y carga relevante; las series indirectas se cuentan',
  'с понижающим коэффициентом. Движок считает direct/effective/tendon/fatigue-weighted сеты отдельно, чтобы не путать объём с «тоннажем».':
    'con un coeficiente reductor. El motor cuenta por separado las series direct/effective/tendon/fatigue-weighted para no confundir volumen con "tonelaje".',
  'arm-volume.engine.ts — практика/эвристика проекта': 'arm-volume.engine.ts — práctica/heurística del proyecto',
  'RIR — повторы в запасе': 'RIR — repeticiones en reserva',
  'Сколько повторов осталось до отказа: RIR 2 — «два в запасе».':
    'Cuántas repeticiones quedan hasta el fallo: RIR 2 — "dos en reserva".',
  'RIR (reps in reserve) — субъективный запас повторов до мышечного отказа; RIR 0 означает работу до отказа.':
    'RIR (reps in reserve) — reserva subjetiva de repeticiones hasta el fallo muscular; RIR 0 significa trabajar al fallo.',
  'В ARM-плане RIR — ориентир для подбора веса и авторегуляции: коридор 1–2 близок к практике гипертрофии/силы,':
    'En el plan ARM, el RIR es una referencia para elegir el peso y la autorregulación: el corredor 1–2 se acerca a la práctica de hipertrofia/fuerza,',
  'а в опасных позициях (стол, боковое давление, hook) подходы с запасом — практика безопасности. Точность RIR не идеальна.':
    'y en posiciones peligrosas (mesa, presión lateral, hook) las series con reserva son práctica de seguridad. La precisión del RIR no es ideal.',
  'arm-methodology.ts (принцип rir-proximity; Zourdos 2016, Robinson 2024, Refalo 2024, Holmes 2026)':
    'arm-methodology.ts (principio rir-proximity; Zourdos 2016, Robinson 2024, Refalo 2024, Holmes 2026)',
  'RPE — воспринимаемое усилие': 'RPE — esfuerzo percibido',
  'Шкала тяжести подхода от 1 до 10 (10 — отказ).': 'Escala de dificultad de la serie de 1 a 10 (10 — fallo).',
  'RPE (rate of perceived exertion) — субъективная оценка тяжести: RPE 8 эквивалентен примерно RIR 2, RPE 10 — отказу.':
    'RPE (rate of perceived exertion) — valoración subjetiva de la dificultad: RPE 8 equivale aproximadamente a RIR 2, RPE 10 al fallo.',
  'В ARM-плане RPE/RIR используются как ориентир нагрузки и самоконтроля; это шкала самочувствия, а не лабораторная метрика.':
    'En el plan ARM, RPE/RIR se usan como referencia de carga y autocontrol; es una escala de percepción, no una métrica de laboratorio.',
  'arm-methodology.ts (принцип rir-proximity)': 'arm-methodology.ts (principio rir-proximity)',
  'e1RM — оценка одноповторного максимума': 'e1RM — máximo a una repetición estimado',
  'Расчётный 1RM по весу и числу повторов (приблизительно).':
    '1RM calculado a partir del peso y las repeticiones (aproximado).',
  'e1RM (estimated one-rep max) оценивают по подходу с весом и повторами (например, формулой Эпли).':
    'e1RM (estimated one-rep max) se estima a partir de una serie con peso y repeticiones (por ejemplo, con la fórmula de Epley).',
  'В ARM это практическая оценка для процентов и прогрессии: точность зависит от упражнения, пола, стажа и числа повторов,':
    'En ARM es una estimación práctica para porcentajes y progresión: la precisión depende del ejercicio, el sexo, la experiencia y el número de repeticiones,',
  'поэтому результат не считают точным измерением.': 'por eso el resultado no se considera una medición exacta.',
  'arm-methodology.ts (принцип monitoring-progression; García-Ramos 2021)':
    'arm-methodology.ts (principio monitoring-progression; García-Ramos 2021)',
  '1RM — одноповторный максимум': '1RM — máximo a una repetición',
  'Максимальный вес, который можно поднять один раз с полной техникой.':
    'El peso máximo que se puede levantar una vez con técnica completa.',
  '1RM — фактический максимум на один повтор. В ARM-плане 1RM не требуется постоянно: чаще используют workMax и рабочие':
    '1RM es el máximo real a una repetición. El plan ARM no exige el 1RM de forma constante: se suelen usar workMax y los',
  'диапазоны RIR, а тестовые попытки на максимум — только когда это безопасно и уместно (например, тест-неделя или старт).':
    'rangos de RIR, y las tentativas máximas de prueba solo cuando es seguro y oportuno (por ejemplo, semana de prueba o inicio de competición).',
  'workMax — рабочий максимум': 'workMax — máximo de trabajo',
  'Опорный вес для расчёта процентов нагрузки в плане.':
    'Peso de referencia para calcular los porcentajes de carga en el plan.',
  'workMax — рабочий максимум (кг) по мышце или упражнению, от которого билдер считает проценты веса в подходах.':
    'workMax — máximo de trabajo (kg) por músculo o ejercicio, a partir del cual el constructor calcula los porcentajes de peso en las series.',
  'Он может прийти из введённых значений, бенчмарков, калибровки или прошлого плана; если workMax не задан,':
    'Puede venir de valores introducidos, benchmarks, calibración o un plan anterior; si workMax no está definido,',
  'вес в плане — ориентир (оценка), и это честно помечается.':
    'el peso en el plan es una referencia (estimación), y eso se marca con honestidad.',
  Калибровка: 'Calibración',
  'Замер рабочих максимумов по тестовым подходам.': 'Medición de los máximos de trabajo mediante series de prueba.',
  'Калибровка — протокол замеров (например, подходы на 5–8 повторов с RIR 2 или холды), по которым движок оценивает workMax':
    'La calibración es un protocolo de mediciones (por ejemplo, series de 5–8 repeticiones con RIR 2 o sostenes) con el que el motor estima workMax',
  'для мышц и упражнений. Неделя 1 может быть калибровочной (`calibrationPending`): тестовый подход → ввод факта → пересбор плана.':
    'para músculos y ejercicios. La semana 1 puede ser de calibración (`calibrationPending`): serie de prueba → introducir el dato real → reconstruir el plan.',
  'Числа калибровки — практические ориентиры, не медицинская норма.':
    'Los números de calibración son referencias prácticas, no una norma médica.',
  'Тест-неделя': 'Semana de prueba',
  'Плановая неделя тестов/калибровки каждые N недель.': 'Una semana planificada de pruebas/calibración cada N semanas.',
  'Тест-неделя (`testWeekEvery`) вставляет в план блок тестовых упражнений для сверки прогресса и калибровки workMax.':
    'La semana de prueba (`testWeekEvery`) inserta en el plan un bloque de ejercicios de prueba para verificar el progreso y calibrar workMax.',
  'Она не равна соревновательному пику: цель — собрать факт для следующего пересбора. Интервал и состав — практика проекта.':
    'No equivale al pico competitivo: el objetivo es recoger datos reales para la siguiente reconstrucción. El intervalo y el contenido son práctica del proyecto.',
  'Прогрессия нагрузки': 'Progresión de carga',
  'Правило, как растут вес, повторы или время холда от недели к неделе.':
    'La regla de cómo crecen el peso, las repeticiones o el tiempo de sostén de una semana a otra.',
  'Прогрессия задаёт, что считать успехом и когда повышать нагрузку: double progression (повторы в блоке, затем вес),':
    'La progresión define qué cuenta como éxito y cuándo subir la carga: doble progresión (repeticiones en el bloque, luego peso),',
  'линейная ставка %/нед, wave (тяжёлая/средняя/лёгкая недели) или авто-режим. В плане стиль прогрессии виден в `plan.progressionStyle`;':
    'una tasa lineal %/sem, wave (semanas pesada/media/ligera) o modo auto. En el plan el estilo de progresión se ve en `plan.progressionStyle`;',
  'в делод и пик веса обычно не растут.': 'en descarga y pico los pesos normalmente no aumentan.',
  'ACWR — острое/хроническое отношение нагрузки': 'ACWR — relación de carga aguda/crónica',
  'Отношение нагрузки последних дней к средней за недели.':
    'La relación entre la carga de los últimos días y el promedio de las semanas.',
  'ACWR (acute:chronic workload ratio) сравнивает быструю нагрузку (обычно 7 дней) с хронической базой (обычно 28 дней).':
    'ACWR (acute:chronic workload ratio) compara la carga rápida (normalmente 7 días) con la base crónica (normalmente 28 días).',
  'В ARM-плане высокий ACWR — сигнал снизить объём или сделать разгрузку; это правило практики и эвристика, а не диагноз':
    'En el plan ARM, un ACWR alto es una señal para bajar volumen o hacer descarga; es una regla de práctica y heurística, no un diagnóstico',
  'и не точный прогноз травмы.': 'ni un pronóstico exacto de lesión.',
  'sRPE — субъективная нагрузка сессии': 'sRPE — carga subjetiva de la sesión',
  'RPE сессии, умноженный на её длительность (условные единицы нагрузки).':
    'RPE de la sesión multiplicado por su duración (unidades arbitrarias de carga).',
  'sRPE (session RPE) — способ оценить нагрузку сессии: воспринимаемое усилие умножают на минуты работы.':
    'sRPE (session RPE) es una forma de estimar la carga de la sesión: el esfuerzo percibido se multiplica por los minutos de trabajo.',
  'В ARM-дневнике высокий sRPE служит поводом для авторегуляции (снизить объём/добавить отдых) — это практика,':
    'En el diario ARM, un sRPE alto sirve de motivo para autorregular (bajar volumen/añadir descanso) — es práctica,',
  'а не лабораторная метрика.': 'no una métrica de laboratorio.',
  'Готовность (readiness)': 'Preparación (readiness)',
  'Светофор состояния: зелёный/жёлтый/красный по сну, HRV, стрессу и самочувствию.':
    'Semáforo de estado: verde/amarillo/rojo según sueño, HRV, estrés y cómo te sientes.',
  'Готовность сводит сон, HRV, стресс и самочувствие в статус green/yellow/red. Красная готовность в плане — повод сделать':
    'La preparación combina sueño, HRV, estrés y bienestar en un estado green/yellow/red. La preparación roja en el plan es motivo para hacer',
  'первую неделю разгрузочной (практика авторегуляции); жёлтая может применяться только по явному opt-in и честно помечается.':
    'de la primera semana una descarga (práctica de autorregulación); la amarilla solo puede aplicarse con opt-in explícito y se marca con honestidad.',
  'Это не медицинская оценка.': 'Esto no es una evaluación médica.',
  'HRV — вариабельность сердечного ритма': 'HRV — variabilidad de la frecuencia cardíaca',
  'Показатель восстановления по разбросу интервалов пульса (мс).':
    'Indicador de recuperación según la dispersión de los intervalos de pulso (ms).',
  'HRV (heart rate variability) вводится в миллисекундах (или z-отклонением от базы) и влияет на множитель восстановления.':
    'HRV (heart rate variability) se introduce en milisegundos (o como desviación z respecto a la base) e influye en el multiplicador de recuperación.',
  'Это вспомогательный сигнал, а не диагноз: один высокий или низкий замер не меняет план без контекста сна, стресса и самочувствия.':
    'Es una señal auxiliar, no un diagnóstico: una sola medición alta o baja no cambia el plan sin el contexto de sueño, estrés y bienestar.',
  'DOMS / мышечная боль': 'DOMS / dolor muscular',
  'Отложенная болезненность и боль, контролируемые боль-монитором.':
    'Molestia tardía y dolor controlados por el monitor de dolor.',
  'DOMS — отложенная мышечная болезненность после непривычной нагрузки; в ARM отдельно следят за болью локтя, плеча и кисти.':
    'DOMS es la molestia muscular tardía tras una carga no habitual; en ARM se vigilan por separado el dolor de codo, hombro y muñeca.',
  'Боль-монитор 24/48 ч и чек-ины оценивают динамику (вердикты stop/deload/caution/no_data) как правило прогрессии,':
    'El monitor de dolor 24/48 h y los check-ins evalúan la dinámica (veredictos stop/deload/caution/no_data) como regla de progresión,',
  'а не диагноз. При острой или нарастающей боли — остановиться и обратиться к врачу.':
    'no un diagnóstico. Ante dolor agudo o creciente, detenerse y acudir al médico.',
  'Возврат к нагрузке': 'Retorno a la carga',
  'Фазы и потолки веса/RIR/холда после перерыва или травмы.':
    'Fases y topes de peso/RIR/sostén tras un descanso o lesión.',
  'Возврат к нагрузке задаёт фазы (hold → изометрия → лёгкая нагрузка → набор → возврат → нагрузка) и верхние границы':
    'El retorno a la carga define fases (hold → isometría → carga ligera → acumulación → retorno → carga) y límites superiores',
  'веса (% workMax), RIR и времени холда. Это практика/эвристика проекта, а не медицинское назначение: допуск после травмы —':
    'de peso (% workMax), RIR y tiempo de sostén. Es práctica/heurística del proyecto, no una prescripción médica: la autorización tras una lesión es',
  'решение врача, при острой боли план не тренировочный.':
    'decisión del médico; con dolor agudo el plan no es de entrenamiento.',
  'Делод (разгрузочная неделя)': 'Descarga (semana de recuperación)',
  'Неделя со сниженным объёмом/усилием для восстановления.':
    'Una semana con volumen/esfuerzo reducido para recuperarse.',
  'Делод снижает объём и близость к отказу (в плане — множитель недели около 0.6, без живого стола). Обычно такая неделя':
    'La descarga reduce el volumen y la cercanía al fallo (en el plan — un multiplicador semanal de unos 0.6, sin mesa en vivo). Normalmente esa semana',
  'появляется каждые 4 недели (у 50+ — чаще) или после красной готовности/болей. Числа делода — консервативная практика':
    'aparece cada 4 semanas (en 50+ — más a menudo) o tras preparación roja/dolores. Los números de la descarga son práctica conservadora',
  'проекта; в методологии к ним подан RCT Pancar 2026 с оговорками.':
    'del proyecto; en la metodología se cita para ellos el RCT de Pancar 2026 con salvedades.',
  '(принцип deload)': '(principio deload)',
  Тейпер: 'Taper',
  'Плавное снижение нагрузки перед стартом с сохранением интенсивности.':
    'Reducción gradual de la carga antes del inicio manteniendo la intensidad.',
  'Тейпер — окно перед соревнованием, когда объём снижают, а интенсивность и специфику стола сохраняют, чтобы подойти свежим.':
    'El taper es la ventana previa a la competición en la que se reduce el volumen y se mantienen la intensidad y la especificidad de mesa para llegar fresco.',
  'В ARM-плане есть окна под пики A/B/C; WAF-тейпер длиннее типичного пауэрлифтинг-тейпера, поэтому числа — ориентир, а не норматив.':
    'El plan ARM tiene ventanas para picos A/B/C; el taper WAF es más largo que un taper típico de powerlifting, así que los números son una referencia, no una norma.',
  '(принцип taper; Winwood 2026 SR)': '(principio taper; Winwood 2026 SR)',
  'Пик (старт)': 'Pico (competición)',
  'Стартовая точка плана (A/B/C) и фаза вывода на соревновательный максимум.':
    'El punto de partida del plan (A/B/C) y la fase de pico hacia el máximo competitivo.',
  'Пик — и конкретный старт в календаре (приоритет A/B/C с окном тейпера), и фаза `peaking`, где объём снижен ради свежести':
    'Un pico es tanto un inicio concreto en el calendario (prioridad A/B/C con ventana de taper) como la fase `peaking`, donde el volumen se reduce por frescura',
  'и специфики. Мульти-пиковость позволяет вести несколько стартов в одном плане; восстановительная неделя после старта планируется отдельно.':
    'y especificidad. El multi-pico permite llevar varios inicios en un mismo plan; la semana de recuperación tras el inicio se planifica por separado.',
  Мезоцикл: 'Mesociclo',
  'Блок из нескольких недель с общей фазой и целью.': 'Un bloque de varias semanas con una fase y un objetivo comunes.',
  'Мезоцикл объединяет недели в смысловой блок: база (накопление), силовой блок (интенсификация), разгрузка или пик.':
    'El mesociclo agrupa semanas en un bloque con sentido: base (acumulación), bloque de fuerza (intensificación), descarga o pico.',
  'В плане это `plan.blocks`/`week.block`; длина блока зависит от цели и календаря, а не является универсальной константой.':
    'En el plan esto es `plan.blocks`/`week.block`; la duración del bloque depende del objetivo y el calendario y no es una constante universal.',
  Микроцикл: 'Microciclo',
  'Обычно одна неделя плана: фаза, сессии, объём и восстановление.':
    'Normalmente una semana del plan: fase, sesiones, volumen y recuperación.',
  'Микроцикл — самый мелкий цикл плана, в ARM-планировщике это неделя (`ArmWeek`): её фаза, набор сессий, множитель объёма':
    'El microciclo es el ciclo más pequeño del plan; en el planificador ARM es una semana (`ArmWeek`): su fase, conjunto de sesiones, multiplicador de volumen',
  'и стол-режим. Изменения между микроциклами (объём, делод, авторегуляция) объясняются на уровне недели.':
    'y el modo de mesa. Los cambios entre microciclos (volumen, descarga, autorregulación) se explican a nivel de semana.',
  'Блок (мезо-блок)': 'Bloque (meso-bloque)',
  'Именованный отрезок недель: База, Силовой блок, Разгрузка, Пик.':
    'Un tramo con nombre de semanas: Base, Bloque de fuerza, Descarga, Pico.',
  'Блок задаёт объектив отрезка плана (например, «объём, сухожилия, техника» или «интенсивность, дожим слабых точек»).':
    'El bloque fija el objetivo del tramo del plan (por ejemplo, «volumen, tendones, técnica» o «intensidad, cierre de puntos débiles»).',
  'Блоки строятся по фазам или берутся из именного цикла; сессия и неделя наследуют цель блока.':
    'Los bloques se construyen por fases o se toman de un ciclo con nombre; la sesión y la semana heredan el objetivo del bloque.',
  Накопление: 'Acumulación',
  'Фаза объёма, техники и адаптации сухожилий.': 'La fase de volumen, técnica y adaptación de tendones.',
  'Фаза накопления строит базу: недельные подходы, техника, сухожильная адаптация, умеренная интенсивность.':
    'La fase de acumulación construye la base: series semanales, técnica, adaptación tendinosa, intensidad moderada.',
  'В плане это недели с фазой `accumulation`; конкретные объёмы — практика/эвристика движка, а не РКИ по армрестлингу.':
    'En el plan son semanas con la fase `accumulation`; los volúmenes concretos son práctica/heurística del motor, no un ECA sobre armwrestling.',
  Интенсификация: 'Intensificación',
  'Фаза роста интенсивности и силовой специфики.': 'La fase de aumento de la intensidad y la especificidad de fuerza.',
  'Фаза интенсификации поднимает долю тяжёлых подходов и специфичных углов/стола при более умеренном объёме.':
    'La fase de intensificación sube la proporción de series pesadas y ángulos/mesa específicos con un volumen más moderado.',
  'Цель — дожим слабых точек и силовая готовность перед пиком; переход не является обязательным для всех целей.':
    'El objetivo es cerrar puntos débiles y lograr preparación de fuerza antes del pico; la transición no es obligatoria para todos los objetivos.',
  Пикирование: 'Puesta a punto (peaking)',
  'Фаза вывода на пик: меньше объёма, больше свежести и специфики.':
    'La fase de puesta a punto: menos volumen, más frescura y especificidad.',
  'Пикирование (`peaking`) снижает объём и усталость, оставляя соревновательный вектор и технику.':
    'La puesta a punto (`peaking`) reduce el volumen y la fatiga, manteniendo el vector competitivo y la técnica.',
  'В отличие от тейпера, это фаза плана; она обычно примыкает к старту и не сочетается с PR-работой.':
    'A diferencia del taper, es una fase del plan; suele ir pegada al inicio y no se combina con trabajo de PR.',
  'Сухожильный лимит': 'Límite tendinoso',
  'Недельный лимит кондиционирующих сетов для сухожилий (эвристика).':
    'El límite semanal de series de acondicionamiento para tendones (heurística).',
  'Лимит ограничивает недельный объём кондиционирующей работы на сухожилия/локоть (ориентир по уровню: 12/16/18/22 сета —':
    'El límite acota el volumen semanal de trabajo de acondicionamiento para tendones/codo (referencia por nivel: 12/16/18/22 series —',
  'внутренняя эвристика репозитория, не число из статьи). Спортивная работа (стол, пронация, кисть) этим лимитом не капается;':
    'heurística interna del repositorio, no un número de un artículo). El trabajo deportivo (mesa, pronación, muñeca) no queda limitado por este tope;',
  'при боли в локте объём снижают.': 'con dolor en el codo se reduce el volumen.',
  '(принцип tendon-heuristic)': '(principio tendon-heuristic)',
  'Практический недельный кап объёма hook/пронации (по умолчанию 12 сетов).':
    'Tope semanal práctico de volumen de hook/pronación (12 series por defecto).',
  'Hook-cap ограничивает недельный объём упражнений hook-зоны (сгибатели-пронаторы, медиальный локоть), по умолчанию — 12 сетов':
    'El hook-cap limita el volumen semanal de ejercicios de la zona hook (flexores-pronadores, codo medial), por defecto 12 series',
  'в неделю. Это практика/эвристика клуба, а не число из статьи: в методологии hook связан с травмой локтя в exploratory-опросе':
    'por semana. Es práctica/heurística del club, no un número de un artículo: en la metodología, el hook se asocia con lesión de codo en una encuesta exploratoria',
  '(OR 2.5, малая выборка), поэтому при боли в локте объём снижают.':
    '(OR 2.5, muestra pequeña), por eso con dolor en el codo se reduce el volumen.',
  '(принцип hook-elbow)': '(principio hook-elbow)',
  'SFR — стимул/усталость (эвристика)': 'SFR — estímulo/fatiga (heurística)',
  'Оценка 1–5: сколько стимула даёт упражнение на единицу усталости.':
    'Puntuación 1–5: cuánto estímulo da el ejercicio por unidad de fatiga.',
  'SFR (stimulus-to-fatigue ratio) в каталоге ARM — детерминированная эвристика 1–5 из флагов упражнения (пик, растяжение, пауза,':
    'SFR (stimulus-to-fatigue ratio) en el catálogo ARM es una heurística determinista 1–5 a partir de las marcas del ejercicio (pico, estiramiento, pausa,',
  'усталость, суставы). Вместе с ней показывают tier S/A/B/C, но это не медицинская норма и не доказательное число —':
    'fatiga, articulaciones). Junto a ella se muestra el tier S/A/B/C, pero no es una norma médica ni un número basado en evidencia —',
  'просто ориентир для выбора и ротации.': 'solo una referencia para elegir y rotar.',
  'TUT / темп': 'TUT / tempo',
  'Время под нагрузкой и темп выполнения (например, 3-1-1-0).':
    'Tiempo bajo carga y tempo de ejecución (por ejemplo, 3-1-1-0).',
  'TUT (time under tension) — время, которое мышца проводит под нагрузкой; в плане темп задают цифрами (эксцентрика-пауза-концентрика-пауза).':
    'TUT (time under tension) es el tiempo que el músculo pasa bajo carga; en el plan el tempo se fija con cifras (excéntrica-pausa-concéntrica-pausa).',
  'В ARM темп используют для контроля техники, паузы в пике и статических акцентов; конкретные цифры — практика проекта, а не универсальная норма.':
    'En ARM el tempo se usa para controlar la técnica, la pausa en el pico y los acentos estáticos; las cifras concretas son práctica del proyecto, no una norma universal.',
  '/ arm-exercise-why.ts (темп/пауза)': '/ arm-exercise-why.ts (tempo/pausa)',
  'Стол / table time': 'Mesa / table time',
  'Время и доля сессий за соревновательным столом.': 'Tiempo y proporción de sesiones en la mesa de competición.',
  'Table time — работа непосредственно за столом (спарринг, старты, удержание, специфичные углы). В плане задаётся доля сессий':
    'Table time — trabajo directamente en la mesa (sparring, inicios, sostén, ángulos específicos). En el plan se define la proporción de sesiones',
  'за столом (`tableRatio`) и недельный режим стола 3/2/1 (умеренный/тяжёлый/стрессовый); практика Кузнецова ориентирует на ≥50%':
    'en la mesa (`tableRatio`) y el modo de mesa semanal 3/2/1 (moderado/pesado/estresante); la práctica de Kuznetsov orienta a ≥50%',
  'тренировок за столом, но это практика, а не доказанная норма.':
    'de entrenamientos en la mesa, pero es práctica, no una norma demostrada.',
  'Команды рефери: «Ready…» — постановка, «Go» — старт.': 'Órdenes del árbitro: «Ready…» — colocación, «Go» — inicio.',
  'Ready…Go — процедура старта: после «Ready» движение запрещено, старт — только по «Go». На тренировках пауза между командами':
    'Ready…Go es el procedimiento de inicio: tras «Ready» está prohibido moverse, el inicio es solo con «Go». En los entrenamientos la pausa entre órdenes',
  'варьируется 1–3 с (практика), чтобы отрабатывать реакцию без фальстарта; в плане есть дриллы реакции и замирания.':
    'varía 1–3 s (práctica) para entrenar la reacción sin salida falsa; el plan incluye drills de reacción y congelamiento.',
  'Старт / стартовая позиция': 'Inicio / posición inicial',
  'Исходное положение до старта: локоть на подушке, кисть и плечо в линии.':
    'Posición inicial antes del inicio: codo en la almohadilla, muñeca y hombro en línea.',
  'Старт — позиция до команды: локоть на подушке, плечо над кистью, корпус за рукой, захват закрыт.':
    'Inicio — la posición antes de la orden: codo en la almohadilla, hombro sobre la muñeca, torso detrás del brazo, agarre cerrado.',
  'Правильная стартовая позиция и ось кисть–локоть–плечо — часть техники безопасности (наблюдательные данные связывают':
    'La posición inicial correcta y el eje muñeca–codo–hombro forman parte de la técnica de seguridad (datos observacionales relacionan',
  'разбитую ось и защитную зону с переломами плеча).': 'un eje roto y la zona defensiva con fracturas de húmero).',
  '(принцип specificity-technique)': '(principio specificity-technique)',
  'Ремень (strap)': 'Correa (strap)',
  'Судейский ремень, который надевают после срыва хвата.':
    'La correa del árbitro que se coloca tras un resbalón de agarre.',
  'Ремень — штатный элемент правил WAF: после срыва хвата рефери назначает судейский хват, при повторном срыве — ремень':
    'La correa es un elemento estándar de las reglas WAF: tras un resbalón de agarre el árbitro asigna agarre de árbitro, ante un segundo resbalón — la correa',
  '(см. §8.5 снимка WAF 2026). В плане ремень — отдельная техника: изометрия, containment, вектор как в борьбе; отказ вязаться — фол.':
    '(véase §8.5 de la instantánea WAF 2026). En el plan, la correa es una técnica aparte: isometría, containment, vector como en lucha; negarse a atarse es falta.',
  Фол: 'Falta',
  'Нарушение правил (отрыв локтя, срыв хвата, неспортивное поведение).':
    'Infracción de las reglas (despegue del codo, resbalón de agarre, conducta antideportiva).',
  'Фол фиксирует рефери: отрыв локтя, движение до команды, провал плеча, срыв хвата, отказ от ремня, неспортивное поведение.':
    'El árbitro registra una falta: despegue del codo, movimiento antes de la orden, caída del hombro, resbalón de agarre, negativa a la correa, conducta antideportiva.',
  'По снимку WAF 2026 (раздел 8) два фола — поражение в схватке, а два предупреждения считаются одним фолом; уточняйте у организаторов.':
    'Según la instantánea WAF 2026 (sección 8), dos faltas son derrota en el combate y dos advertencias cuentan como una falta; confirma con los organizadores.',
  Фальстарт: 'Salida falsa',
  'Движение до команды «Go» после «Ready».': 'Movimiento antes de la orden «Go» tras «Ready».',
  'Фальстарт — начало движения до «Go». В WAF-процедуре это нарушение старта (предупреждение/фол по решению рефери);':
    'La salida falsa es iniciar el movimiento antes de «Go». En el procedimiento WAF es una violación del inicio (advertencia/falta a criterio del árbitro);',
  'в плане фальстарты и реакция отслеживаются дриллами (реакция на команду, замирание по свистку).':
    'en el plan, las salidas falsas y la reacción se siguen con drills (reacción a la orden, congelamiento al silbato).',
  'Формат армлифтинга: открывающий вес обязателен, попытки в отведённую минуту.':
    'Formato de armlifting: el peso inicial es obligatorio, intentos dentro del minuto asignado.',
  'LMS (Last Man Standing) — формат Armlifting USA: открывающий вес обязателен, после вызова даётся 1 минута на попытки внутри неё':
    'LMS (Last Man Standing) es un formato de Armlifting USA: el peso inicial es obligatorio, tras el aviso se da 1 minuto para intentos dentro de él',
  'без ограничения числа попыток, неудачная попытка — выбывание. Используется в прогнозе попыток/платформы; точные правила — в arm-rulebook.':
    'sin límite en el número de intentos; un intento fallido implica eliminación. Se usa en la previsión de intentos/plataforma; las reglas exactas están en arm-rulebook.',
  'Формат армлифтинга: 3 раунда, потоки (flights) по весу/категории.':
    'Formato de armlifting: 3 rondas, flights por peso/categoría.',
  'Flights & Rounds — формат Armlifting USA: три раунда, потоки примерно равного размера (до 14 атлетов), открывающие попытки':
    'Flights & Rounds es un formato de Armlifting USA: tres rondas, flights de tamaño aproximadamente igual (hasta 14 atletas), intentos iniciales',
  'объявляются на взвешивании, заявка подаётся в течение 60 с, пропуск заявки — шаг +2.5 кг (5 lb) к следующей попытке.':
    'se anuncian en el pesaje, la solicitud se presenta en 60 s, omitir la solicitud supone un paso de +2.5 kg (5 lb) al siguiente intento.',
  'Порядок — по возрастанию веса в раунде; детали зашиты в arm-rulebook.':
    'El orden es por peso ascendente en la ronda; los detalles están integrados en arm-rulebook.',
  Попытка: 'Intento',
  'Одно соревновательное поднятие/удержание заявленного веса.':
    'Un único levantamiento/sostén competitivo del peso declarado.',
  'Попытка — одно выполнение упражнения на платформе с заявленным весом или временем. В армлифтинге попытки организуют раунды/форматы':
    'Un intento es una ejecución del ejercicio en la plataforma con el peso o tiempo declarado. En armlifting, los intentos se organizan en rondas/formatos',
  '(LMS, Rising Bar, Flights & Rounds); в ARM-плане попытки прогнозируются движком симуляции по нормативам.':
    '(LMS, Rising Bar, Flights & Rounds); en el plan ARM, los intentos se prevén con el motor de simulación según los estándares.',
  'Opener — открывающая попытка': 'Opener — intento inicial',
  'Первый заявленный вес (или время) на соревновании.': 'El primer peso (o tiempo) declarado en la competición.',
  'Opener — стартовая попытка, которую обычно берут надёжно, чтобы зафиксировать результат и войти в борьбу.':
    'Opener — el intento inicial, que normalmente se hace con seguridad para fijar un resultado y entrar en la lucha.',
  'В форматах Armlifting USA открывающий вес для трёх дисциплин объявляют на взвешивании (Flights & Rounds), а в LMS он обязателен.':
    'En los formatos de Armlifting USA el peso inicial de las tres disciplinas se anuncia en el pesaje (Flights & Rounds), y en LMS es obligatorio.',
  'Платформа (помост)': 'Plataforma',
  'Соревновательная зона и снаряды армлифтинга; также «шкала платформы».':
    'La zona de competición y los implementos de armlifting; también «escala de plataforma».',
  'Платформа — место выполнения соревновательных упражнений и совокупность стандартных снарядов (RT, Axle, Saxon, Hub и др.).':
    'La plataforma es el lugar donde se realizan los ejercicios de competición y el conjunto de implementos estándar (RT, Axle, Saxon, Hub, etc.).',
  'В ARM-плане «шкала платформы» (`PLATFORM_WR`) задаёт ориентиры по весам/нормативам для расчёта процентов; уровни — ориентиры, не универсальные WR.':
    'En el plan ARM la «escala de plataforma» (`PLATFORM_WR`) fija referencias de pesos/estándares para calcular porcentajes; los niveles son referencias, no WR universales.',
  'Вращающаяся рукоять 60 мм для хвата-поддержки (Armlifting).':
    'Mango giratorio de 60 mm para agarre de sostén (Armlifting).',
  'Rolling Thunder — классический снаряд армлифтинга: гладкая вращающаяся рукоять диаметром 60 мм, развивает хват-поддержку (support).':
    'Rolling Thunder es un implemento clásico de armlifting: un mango giratorio liso de 60 mm de diámetro, desarrolla agarre de sostén (support).',
  'В лестнице имплементов RT стоит после Fat Gripz; в плане используется для тренировки и как соревновательное событие.':
    'En la escalera de implementos, RT va después de Fat Gripz; en el plan se usa para entrenar y como evento de competición.',
  'Толстый гриф 51 мм (2″) для становой/поддержки (Armlifting).':
    'Barra gruesa de 51 mm (2″) para peso muerto/sostén (Armlifting).',
  'Apollon Axle — толстогрифовая штанга диаметром 51 мм (2 дюйма), соревновательное упражнение армлифтинга на хват-поддержку.':
    'Apollon Axle es una barra gruesa de 51 mm (2 pulgadas) de diámetro, ejercicio competitivo de armlifting para agarre de sostén.',
  'В плане — ступень лестницы имплементов и силовой вектор хвата; не путать с обычным грифом 28–29 мм.':
    'En el plan es un escalón de la escalera de implementos y un vector de fuerza de agarre; no confundir con una barra normal de 28–29 mm.',
  'Pinch — щипок': 'Pinch — pinza',
  'Хват щипком (большой палец сбоку, блок/пластины).': 'Agarre de pinza (pulgar al lado, bloque/placas).',
  'Pinch — щипковый хват: снаряд удерживают пальцами и большим пальцем сбоку (pinch block, пластины, Saxon Bar).':
    'Pinch es un agarre de pinza: el implemento se sostiene con los dedos y el pulgar al lado (pinch block, placas, Saxon Bar).',
  'В ARM-мышцах это `grip_pinch`/`thumb`; в плане есть pinch-семьи и релевантные снаряды (Pinch Block, Hub, Saxon).':
    'En los músculos ARM son `grip_pinch`/`thumb`; el plan tiene familias pinch e implementos relevantes (Pinch Block, Hub, Saxon).',
  'Снаряд-«хаб»: щипковое удержание за выступ ладонью/пальцами.':
    'El implemento «hub»: sostén de pinza por un saliente con la palma/los dedos.',
  'IronMind Hub — металлический круг с центральным выступом, который поднимают щипком; развивает большой палец и pinch-хват.':
    'IronMind Hub es un disco metálico con un saliente central que se levanta con pinza; desarrolla el pulgar y el agarre de pinza.',
  'В лестнице имплементов Hub идёт перед CoC Silver Bullet; в плане — упражнения hub-семьи и шкала платформы.':
    'En la escalera de implementos, Hub va antes de CoC Silver Bullet; en el plan — ejercicios de la familia hub y la escala de plataforma.',
  'Щипковый блок IronMind (отдельный снаряд, не ступень лестницы).':
    'Bloque de pinza IronMind (implemento aparte, no un escalón de la escalera).',
  'IronMind Block — щипковый блок IronMind (отдельный снаряд с проёмом под пальцы и упором для большого пальца);':
    'IronMind Block es un bloque de pinza IronMind (implemento aparte con abertura para los dedos y apoyo para el pulgar);',
  'в каноне репозитория это отдельный имплемент `ironmind_block`, а не ступень лестницы имплементов (в отличие от Pinch Block). Развивает pinch/thumb.':
    'en el canon del repositorio es un implemento aparte `ironmind_block`, no un escalón de la escalera de implementos (a diferencia de Pinch Block). Desarrolla pinch/thumb.',
  'arm-types.ts / arm-implement-ladder.engine.ts (комментарий о каноне)':
    'arm-types.ts / arm-implement-ladder.engine.ts (comentario sobre el canon)',
  'Толстогрифовый рычаг/гриф для щипкового хвата (Armlifting).':
    'Palanca/barra de agarre grueso para pinza (Armlifting).',
  'Saxon Bar — толстый гриф сечения 3″×4″ (76×102 мм), за который берутся щипком; одно из базовых соревновательных упражнений армлифтинга':
    'Saxon Bar es una barra gruesa de sección 3″×4″ (76×102 mm) que se agarra con pinza; uno de los ejercicios competitivos básicos de armlifting',
  'наряду с RT, Axle и Hub. В плане — ступень лестницы имплементов и pinch-семья; нормативы — ориентиры платформы.':
    'junto a RT, Axle y Hub. En el plan es un escalón de la escalera de implementos y la familia pinch; los estándares son referencias de plataforma.',
  'Удержание эспандера CoC через «серебряную пулю» на время.':
    'Sostén de un gripper CoC mediante la «silver bullet» por tiempo.',
  'Silver Bullet — упражнение армлифтинга: эспандер CoC сжимают и удерживают на специальной пуле/палочке на время.':
    'Silver Bullet es un ejercicio de armlifting: se aprieta un gripper CoC y se sostiene en una bala/varilla especial por tiempo.',
  'В плане относится к crush-семье и лестнице имплементов (ступень `coc_bullet`); единицы — секунды.':
    'En el plan pertenece a la familia crush y a la escalera de implementos (escalón `coc_bullet`); las unidades son segundos.',
  'Линейка кистевых эспандеров IronMind (от Trainer до No.4).':
    'Línea de grippers de mano IronMind (desde Trainer hasta No.4).',
  'Captains of Crush (CoC) — эспандеры IronMind для хвата-дробления (crush): уровни от Trainer/0.5 до No.4.':
    'Captains of Crush (CoC) son grippers IronMind para agarre de trituración (crush): niveles desde Trainer/0.5 hasta No.4.',
  'В ARM-плане CoC-работа используется для crush-силы и Silver Bullet; число повторов/уровень подбираются по силе, а не по «норме».':
    'En el plan ARM, el trabajo con CoC se usa para fuerza crush y Silver Bullet; el número de repeticiones/nivel se elige según la fuerza, no según una «norma».',
  'Специализированный толстый снаряд/рукоять 50 мм (армлифтинг/медли).':
    'Un implemento/mango grueso especializado de 50 mm (armlifting/medley).',
  'Excalibur — снаряд диаметром 50 мм, встречающийся в медалях/платформенных событиях; в ARM-каталоге — отдельный имплемент `excalibur`.':
    'Excalibur es un implemento de 50 mm de diámetro que aparece en eventos de medley/plataforma; en el catálogo ARM es un implemento aparte `excalibur`.',
  'Тренирует хват-поддержку близко к толстому грифу; конкретные правила события — у организаторов.':
    'Entrena agarre de sostén cercano a una barra gruesa; las reglas concretas del evento son de los organizadores.',
  'Толстые накладки на гриф для утолщения хвата (стартер лестницы).':
    'Fundas gruesas para barra que engrosan el agarre (el inicio de la escalera).',
  'FatGripz — силиконовые накладки, утолщающие обычный гриф/рукоять; в лестнице имплементов это стартовая ступень для адаптации хвата':
    'FatGripz son fundas de silicona que engrosan una barra/mango normal; en la escalera de implementos es el escalón inicial para adaptar el agarre',
  'к толстому диаметру. В плане — инструмент/аксессуар поддержки, а не самостоятельный соревновательный лифт.':
    'a un diámetro grueso. En el plan es una herramienta/accesorio de apoyo, no un levantamiento competitivo por sí solo.',
  'Толстая штанга/рукоять 2″ для становой и хвата (армлифтинг-снаряд).':
    'Barra/mango grueso de 2″ para peso muerto y agarre (implemento de armlifting).',
  'Country Crush — снаряд с толстым грифом/рукоятью 2 дюйма, применяемый в армлифтинг-событиях и медли; в каноне `ARM_IMPLEMENT_LABEL` —':
    'Country Crush es un implemento con barra/mango grueso de 2 pulgadas, usado en eventos de armlifting y medleys; en el canon `ARM_IMPLEMENT_LABEL` es',
  '`country_crush`. Развивает хват-поддержку; в лестницу имплементов не входит и используется как отдельный вариант.':
    '`country_crush`. Desarrolla agarre de sostén; no entra en la escalera de implementos y se usa como variante aparte.',
  'Лестница имплементов': 'Escalera de implementos',
  'Порядок снарядов от простого к сложному: Fat Gripz → RT → Axle → Saxon/Pinch → Hub → Silver Bullet.':
    'Orden de implementos de simple a complejo: Fat Gripz → RT → Axle → Saxon/Pinch → Hub → Silver Bullet.',
  'Лестница имплементов задаёт последовательность освоения снарядов и пороги перехода (доля от WR/ориентира, консервативно).':
    'La escalera de implementos fija la secuencia de dominio de los implementos y los umbrales de paso (fracción del WR/referencia, de forma conservadora).',
  'Только RT опирается на WR IronMind, остальные ступени — пороговые ориентиры приложения; переход идёт по технике и проценту, а не по дате.':
    'Solo RT se basa en el WR de IronMind; los demás escalones son referencias de umbral de la app; el paso va por técnica y porcentaje, no por fecha.',
  'World Armwrestling Federation — международная федерация армрестлинга и её правила.':
    'World Armwrestling Federation — la federación internacional de armwrestling y sus reglas.',
  'WAF — Международная федерация армрестлинга; её правила задают категории, взвешивание, стол, ремень, фолы и стартовую процедуру.':
    'WAF es la Federación Internacional de Armwrestling; sus reglas definen categorías, pesaje, mesa, correa, faltas y el procedimiento de inicio.',
  'В репозитории хранятся снимки WAF 2025/2026 (`arm-rulebook.ts`); план учитывает их как ориентир, но при старте сверяйтесь с актуальной версией у организаторов.':
    'El repositorio guarda instantáneas WAF 2025/2026 (`arm-rulebook.ts`); el plan las usa como referencia, pero en un inicio comprueba la versión actual con los organizadores.',
  'Американская федерация армлифтинга: правила снарядов и форматов.':
    'La federación estadounidense de armlifting: reglas de implementos y formatos.',
  'Armlifting USA (AUSA) проводит армлифтинг-соревнования (RT, Axle, Saxon, Hub и др.) по общей книге правил и протоколам снарядов.':
    'Armlifting USA (AUSA) organiza competiciones de armlifting (RT, Axle, Saxon, Hub, etc.) según un libro de reglas común y protocolos de implementos.',
  'В репозитории — снимок General Rules (edited 12/7/25) и протоколы; форматы: LMS, Rising Bar, Flights & Rounds.':
    'El repositorio tiene una instantánea de General Rules (edited 12/7/25) y protocolos; formatos: LMS, Rising Bar, Flights & Rounds.',
  'Весовая категория': 'Categoría de peso',
  'Группа по массе тела с верхней границей (или Open).': 'Un grupo por masa corporal con un límite superior (o Open).',
  'Весовая категория задаёт потолок массы на взвешивании; границы зависят от федерации, пола и возрастной/para-категории.':
    'La categoría de peso fija el techo de masa en el pesaje; los límites dependen de la federación, el sexo y la categoría de edad/para.',
  'Точные списки хранятся в `arm-rulebook.ts`; планировщик может учитывать целевую категорию при сгонке/тейпере.':
    'Las listas exactas están en `arm-rulebook.ts`; el planificador puede tener en cuenta la categoría objetivo al bajar peso/hacer taper.',
  Взвешивание: 'Pesaje',
  'Официальное измерение массы перед соревнованием.': 'La medición oficial de masa antes de la competición.',
  'Взвешивание фиксирует массу атлета для допуска в категорию; по WAF в снимке: одежда без скидки, утверждённые весы, окно до соревнования,':
    'El pesaje registra la masa del atleta para el acceso a la categoría; según la instantánea WAF: ropa sin descuento, básculas aprobadas, ventana antes de la competición,',
  'переход максимум на одну категорию выше. В Armlifting USA на взвешивании же объявляют открывающие попытки (Flights & Rounds).':
    'paso como máximo a una categoría superior. En Armlifting USA en el pesaje también se anuncian los intentos iniciales (Flights & Rounds).',
  'Возрастная группа': 'Grupo de edad',
  'Дивизион по возрасту: юниоры, adults, masters, grand masters и т.д.':
    'División por edad: juniors, adults, masters, grand masters, etc.',
  'Возрастные группы определяют отдельные зачёты и иногда вес категории: у WAF это Sub-Junior 15 (14–15 лет), Junior 18, Youth 23,':
    'Los grupos de edad definen clasificaciones aparte y a veces el peso de la categoría: en WAF son Sub-Junior 15 (14–15 años), Junior 18, Youth 23,',
  'Senior, Masters 40–49, Grand Masters 50–59 и старше; у AUSA — Open с 13, Teen 13–19, Master I–IV. Возраст исчисляют по календарным годам.':
    'Senior, Masters 40–49, Grand Masters 50–59 y mayores; en AUSA — Open desde 13, Teen 13–19, Master I–IV. La edad se cuenta por años calendario.',
  'Para-класс': 'Clase Para',
  'Класс para-армрестлинга (WAF): PID, PIU, PIDH, PIUH, VI, HI, CPD, CPU.':
    'Clase de para-armwrestling (WAF): PID, PIU, PIDH, PIUH, VI, HI, CPD, CPU.',
  'Para-классы WAF кодируют тип ограничения (например, sit-down PI/PID и др.) и стиль соревнования (sit_down/stand_up).':
    'Las clases para WAF codifican el tipo de discapacidad (por ejemplo, sit-down PI/PID, etc.) y el estilo de competición (sit_down/stand_up).',
  'В плане para-класс влияет на доступные категории и осторожность; точные правила — в снимке WAF, а медицинские вопросы — к специалистам.':
    'En el plan, la clase para influye en las categorías disponibles y la cautela; las reglas exactas están en la instantánea WAF, y las cuestiones médicas van a especialistas.',
  'ER:IR — баланс ротаторов плеча': 'ER:IR — equilibrio de rotadores del hombro',
  'Отношение силы внешних ротаторов к внутренним.':
    'La relación de fuerza de los rotadores externos respecto a los internos.',
  'ER:IR — отношение внешней (external) к внутренней (internal) ротации плеча. В поперечном исследовании армрестлеров (Gonzaga/Pascoa 2026)':
    'ER:IR es la relación de rotación externa (external) a interna (internal) del hombro. En un estudio transversal de armwrestlers (Gonzaga/Pascoa 2026)',
  'ER:IR отставало (0.57–0.58 против ориентира 0.64–0.66), поэтому shoulder_stab получает приоритет объёма.':
    'ER:IR iba rezagado (0.57–0.58 frente a la referencia 0.64–0.66), por eso shoulder_stab recibe prioridad de volumen.',
  'При этом SR/MA (Ismaily 2026) не находит убедительных доказательств, что ER-упражнения меняют ER:IR — работа помечается как практика.':
    'A la vez, un SR/MA (Ismaily 2026) no encuentra evidencia convincente de que los ejercicios ER cambien el ER:IR — el trabajo se marca como práctica.',
  '(принцип shoulder-erir)': '(principio shoulder-erir)',
  'Биомеханика ARM (12 точек / углы)': 'Biomecánica ARM (12 puntos / ángulos)',
  'Разбор рычагов, углов кисти/локтя и слабых звеньев в армрестлинге.':
    'Análisis de palancas, ángulos de muñeca/codo y eslabones débiles en armwrestling.',
  'Биомеханика описывает работу вектора через углы кисти, локтя и плеча (в плане — рабочие углы `workingAngle`: локоть 90/110/120°,':
    'La biomecánica describe el trabajo del vector mediante ángulos de muñeca, codo y hombro (en el plan — ángulos de trabajo `workingAngle`: codo 90/110/120°,',
  'положение предплечья и направление). В репозитории — диагностика по 12 точкам/углам; это практическая модель для выбора упражнений,':
    'posición del antebrazo y dirección). En el repositorio hay diagnóstico por 12 puntos/ángulos; es un modelo práctico para elegir ejercicios,',
  'а не строгая физиологическая норма.': 'no una norma fisiológica estricta.',
  'Журнал схваток (фолы, срыв, ремень, центр, финиш) и разбор тактики.':
    'Registro de combates (faltas, resbalón, correa, centro, final) y análisis de táctica.',
  'Table-IQ — учёт эпизодов стола: фолы, срывы, ремень, удержание центра, победа и время финиша. Движок строит подсказки и инъекции':
    'Table-IQ registra episodios de mesa: faltas, resbalones, correa, mantener el centro, victoria y tiempo de final. El motor construye sugerencias e inyecciones',
  'коррекций (например, containment при частых срывах); логика — практика проекта, а не исследование.':
    'de correcciones (por ejemplo, containment con resbalones frecuentes); la lógica es práctica del proyecto, no investigación.',
  Спарринг: 'Sparring',
  'Тренировочная схватка с контролем интенсивности.': 'Un combate de entrenamiento con intensidad controlada.',
  'Спарринг — практическая схватка в плане, где интенсивность задают (например, 70/90/100%) и учитывают разницу в весе/силе с партнёром.':
    'El sparring es un combate práctico en el plan donde se fija la intensidad (por ejemplo, 70/90/100%) y se tiene en cuenta la diferencia de peso/fuerza con el compañero.',
  '100% спарринг не ставят в каждую неделю и особенно в делод/пик; это практика безопасности, а не формальная норма.':
    'El sparring al 100% no se programa cada semana y menos en descarga/pico; es práctica de seguridad, no una norma formal.',
  'PED-контекст': 'Contexto PED',
  'Учёт фарма-статуса (off/on/cruise/TRT/PCT) без назначений и пропаганды.':
    'Consideración del estado farmacológico (off/on/cruise/TRT/PCT) sin prescripciones ni promoción.',
  'PED-контекст — слой, который честно учитывает заявленный фарма-статус и препараты только как фактор восстановления/объёма,':
    'El contexto PED es una capa que considera con honestidad el estado farmacológico declarado y los fármacos solo como factor de recuperación/volumen,',
  'не выдавая протоколов и доз. Приложение не назначает запрещённые вещества и не заменяет врача; при декларировании статуса':
    'sin dar protocolos ni dosis. La app no prescribe sustancias prohibidas ni sustituye al médico; al declarar el estado',
  'показывается дисклеймер о рисках и вред-редукции.':
    'se muestra un descargo de responsabilidad sobre riesgos y reducción de daños.',
  'PCT — посткурсовая терапия': 'PCT — terapia postciclo',
  'Период восстановления после курса; в плане — фаза `pct` с осторожной нагрузкой.':
    'El periodo de recuperación tras un ciclo; en el plan — la fase `pct` con carga cautelosa.',
  'PCT (post-cycle therapy) — медицински контролируемый этап восстановления после курса; в ARM-контексте это фаза `pct`,':
    'PCT (post-cycle therapy) es una etapa de recuperación tras un ciclo controlada médicamente; en el contexto ARM es la fase `pct`,',
  'где план снижает нагрузку и не стимулирует гонку за объёмом. Приложение не назначает препараты PCT и не даёт схем:':
    'donde el plan reduce la carga y no estimula la carrera por el volumen. La app no prescribe fármacos PCT ni da esquemas:',
  'любые решения — только с врачом; см. дисклеймер.':
    'cualquier decisión solo con un médico; véase el descargo de responsabilidad.',
  'Cruise (поддержка)': 'Cruise (mantenimiento)',
  'Период между курсами на поддерживающем фарма-статусе (в контексте плана).':
    'El periodo entre ciclos con estado farmacológico de mantenimiento (en el contexto del plan).',
  'Cruise — разговорное обозначение поддерживающего периода между курсами; в ARM-контексте статус `cruise` учитывается как фактор':
    'Cruise es la denominación coloquial del periodo de mantenimiento entre ciclos; en el contexto ARM el estado `cruise` se considera un factor',
  'восстановления/планирования, без выдачи схем и доз. Приложение не пропагандирует употребление; решения — с врачом.':
    'de recuperación/planificación, sin dar esquemas ni dosis. La app no promueve el consumo; las decisiones son con un médico.',
  'Применение препарата вне одобренных показаний/инструкции.':
    'Uso de un fármaco fuera de las indicaciones aprobadas/la ficha técnica.',
  'Off-label — использование лекарства способом или по показанию, не указанному в официальной инструкции.':
    'Off-label es el uso de un medicamento de una forma o para una indicación no indicada en la ficha oficial.',
  'В ARM-контексте это фактор риска и повод для дисклеймера; приложение не рекомендует off-label-применение и не заменяет врача.':
    'En el contexto ARM es un factor de riesgo y motivo de descargo de responsabilidad; la app no recomienda el uso off-label ni sustituye al médico.',
  'arm-ped-methodology.ts / медицинский дисклеймер': 'arm-ped-methodology.ts / descargo de responsabilidad médico',
  'Вред-редукция': 'Reducción de daños',
  'Снижение рисков без романтизации и без выдачи запрещённых схем.':
    'Reducción de riesgos sin romanticismo y sin facilitar esquemas prohibidos.',
  'Вред-редукция (harm reduction) — подход, который информирует о рисках и безопасных границах тренировок, не поощряя опасное поведение.':
    'La reducción de daños (harm reduction) es un enfoque que informa sobre riesgos y límites seguros de entrenamiento sin fomentar conductas peligrosas.',
  'В PED-контексте приложение говорит о рисках и враче, не даёт протоколов препаратов; в тренировках включает гейты боли/сухожилий.':
    'En el contexto PED la app habla de riesgos y del médico, no da protocolos de fármacos; en el entrenamiento activa los filtros de dolor/tendones.',
  Дисклеймер: 'Descargo de responsabilidad',
  'План и объяснения — не медицинское назначение и не диагноз.':
    'El plan y las explicaciones no son una prescripción médica ni un diagnóstico.',
  'Дисклеймер напоминает: материал носит образовательно-тренировочный характер, не является медицинской рекомендацией,':
    'El descargo recuerda que el material es educativo y de entrenamiento, no es una recomendación médica,',
  'диагнозом или назначением лечения/препаратов. При острой боли, травме, красных флагах или вопросах фармы — остановиться и обратиться к врачу;':
    'diagnóstico ni prescripción de tratamiento/fármacos. Ante dolor agudo, lesión, señales de alarma o dudas de farmacología, detenerse y acudir al médico;',
  'решения по допуску и лечению — только за специалистом.':
    'las decisiones de autorización y tratamiento son solo del especialista.',
  'методика ARM / медицинский дисклеймер проекта': 'metodología ARM / descargo de responsabilidad médico del proyecto',
  'Фаза схватки': 'Fase del combate',
  'Этапы матча: setup → Ready…Go → старт → середина → пин.':
    'Etapas del combate: setup → Ready…Go → inicio → medio → pin.',
  'Фазовая карта схватки делит матч на установку хвата, ожидание Ready…Go, старт (0–1 с), середину и пин.':
    'El mapa de fases del combate divide el combate en colocación del agarre, espera de Ready…Go, inicio (0–1 s), medio y pin.',
  'Каждая фаза имеет доминантные мышцы, типовые срывы и WAF-риски; в плане фазы связывают слабые точки с упражнениями и дриллами.':
    'Cada fase tiene músculos dominantes, resbalones típicos y riesgos WAF; en el plan, las fases vinculan los puntos débiles con ejercicios y drills.',
  'Модель тейпера (WAF / short / adaptive)': 'Modelo de taper (WAF / short / adaptive)',
  'Выбор длины и формы тейпера: WAF-окно, короткий или адаптивный.':
    'Elección de la duración y forma del taper: ventana WAF, corto o adaptativo.',
  'Модель тейпера определяет, сколько недель до старта снижать объём и как учитывать готовность/ACWR. WAF-окно в планировщике (3 недели) —':
    'El modelo de taper determina cuántas semanas antes del inicio reducir el volumen y cómo tener en cuenta la preparación/ACWR. La ventana WAF en el planificador (3 semanas) es',
  'спортивная практика; короткий/адаптивный тейпер короче и использует множители готовности. Выбор зависит от календаря и самочувствия,':
    'práctica deportiva; el taper corto/adaptativo es más corto y usa multiplicadores de preparación. La elección depende del calendario y del estado,',
  'а не является доказанной нормой.': 'y no es una norma demostrada.',
  'TRT / заместительная терапия': 'TRT / terapia sustitutiva',
  'Тестостерон-заместительная терапия под контролем врача (контекст).':
    'Terapia de reemplazo de testosterona bajo control médico (contexto).',
  'TRT — терапия заместительного уровня тестостерона, назначенная и контролируемая врачом. В ARM-плане статус может учитываться как':
    'TRT es la terapia de nivel sustitutivo de testosterona, prescrita y controlada por un médico. En el plan ARM el estado puede considerarse como',
  'фактор восстановления; приложение не назначает и не корректирует дозы, не заменяет эндокринолога и не поощряет самолечение.':
    'factor de recuperación; la app no prescribe ni ajusta dosis, no sustituye al endocrinólogo y no fomenta la automedicación.',
  'arm-types.ts (pharmaPhase: trt) / дисклеймер': 'arm-types.ts (pharmaPhase: trt) / descargo de responsabilidad',
  'ped-контекст': 'contexto-ped',
  'тест-неделя': 'semana-de-prueba',
  'возврат к нагрузке': 'retorno-a-la-carga',
  'сухожильный лимит': 'limite-tendinoso',
  'весовая категория': 'categoría de peso',
  'возрастная группа': 'grupo de edad',
  'para-класс': 'para-clase',
  'вред-редукция': 'reducción-de-daños',
  'техника (learn)': 'técnica (learn)',
  'изометрия (isometric)': 'isometría (isometric)',
  'нагрузка (load)': 'carga (load)',
  'интеграция (integrate)': 'integración (integrate)',
  'техника/постановка движения — практика': 'técnica/colocación del movimiento — práctica',
  'изометрия/холд — практика': 'isometría/sostén — práctica',
  'рабочая доза ARM_CORRECTIONS — практика': 'dosis de trabajo de ARM_CORRECTIONS — práctica',
  'перенос в основную работу/стол — практика': 'transferencia al trabajo principal/mesa — práctica',
  'учим движение без спешки: RIR/повторы из ARM_CORRECTIONS, затем изометрия':
    'aprender el movimiento sin prisa: RIR/repeticiones de ARM_CORRECTIONS, luego isometría',
  'холд в рабочей позиции: holdSeconds из ARM_CORRECTIONS или 10 с (практика arm-rehab)':
    'sostén en la posición de trabajo: holdSeconds de ARM_CORRECTIONS o 10 s (práctica de arm-rehab)',
  'рабочая доза: +1 сет по волне waveSetsFor (ARM wave), кап perExerciseCap':
    'dosis de trabajo: +1 serie por la ola waveSetsFor (ARM wave), tope perExerciseCap',
  'возврат к базовой дозе и переносу в основную работу/стол':
    'vuelta a la dosis base y a la transferencia al trabajo principal/mesa',
  'weakPoints: мышца «{0}» ({1}) не привязана к мёртвой точке ARM_BIOMECH — отброшена.':
    'weakPoints: el músculo «{0}» ({1}) no está vinculado a un punto muerto de ARM_BIOMECH — descartado.',
  'weakPoints: «{0}» не из ARM_WEAK_POINTS/ARM_MUSCLES — отброшено.':
    'weakPoints: «{0}» no pertenece a ARM_WEAK_POINTS/ARM_MUSCLES — descartado.',
  'weakPoints: больше {0} точек — оставлены первые {1} ({2}); отброшены: {3}.':
    'weakPoints: más de {0} puntos — se conservan los primeros {1} ({2}); descartados: {3}.',
  'ARM_CORRECTIONS (база)': 'ARM_CORRECTIONS (base)',
  'Точка {0}{1}{2}.': 'Punto {0}{1}{2}.',
  'Фаза {0} — {1} (эвристика).': 'Fase {0} — {1} (heurística).',
  ', повторы ≤{0}': ', repeticiones ≤{0}',
  'Травма: объём ×{0}{1} (armInjury*).': 'Lesión: volumen ×{0}{1} (armInjury*).',
  'каталог ARM / ARM_CORRECTIONS': 'catálogo ARM / ARM_CORRECTIONS',
  'weeks {0} вне {1}..{2} — установлено {3}.': 'weeks {0} fuera de {1}..{2} — establecido en {3}.',
  'weeks «{0}» не число — установлено {1}.': 'weeks «{0}» no es un número — establecido en {1}.',
  'weakPoints не заданы — корректирующий блок не построен (weeks: []).':
    'weakPoints no definidos — bloque correctivo no construido (weeks: []).',
  'weakPoints не распознаны (ARM_WEAK_POINTS/ARM_MUSCLES) — корректирующий блок не построен (weeks: []).':
    'weakPoints no reconocidos (ARM_WEAK_POINTS/ARM_MUSCLES) — bloque correctivo no construido (weeks: []).',
  'Точка {0}: нет данных ARM_CORRECTIONS/ARM_BIOMECH — пропущена.':
    'Punto {0}: sin datos de ARM_CORRECTIONS/ARM_BIOMECH — omitido.',
  'Точка {0}: мышца {1} исключена травмой — точка пропущена.':
    'Punto {0}: músculo {1} excluido por lesión — punto omitido.',
  'Точка {0}: травма ограничивает объём ×{1}{2} (armInjury*).':
    'Punto {0}: la lesión limita el volumen ×{1}{2} (armInjury*).',
  'Точка {0}: нет доступных упражнений{1} — точка пропущена.':
    'Punto {0}: sin ejercicios disponibles{1} — punto omitido.',
  'Нет доступных корректирующих упражнений (оборудование/травмы/пулы) — блок пуст (weeks: []).':
    'Sin ejercicios correctivos disponibles (equipo/lesiones/pooles) — bloque vacío (weeks: []).',
  'Точки блока ({0} из {1}): {2}.': 'Puntos del bloque ({0} de {1}): {2}.',
  '{0} нед: фазы {1} (консервативная практика/эвристика, не медицинское назначение).':
    '{0} sem: fases {1} (práctica/heurística conservadora, no prescripción médica).',
  'Дозы: ARM_CORRECTIONS + doseForCauseV2 (сеты/повторы/RIR/%) и waveSetsFor (+1 сет в load); лимиты — perExerciseCap/sessionLimitsForArm; оборудование — armEquipmentAllows; травмы — armInjuryVolumeFactor/armInjuryRepsCap.':
    'Dosis: ARM_CORRECTIONS + doseForCauseV2 (series/repeticiones/RIR/%) y waveSetsFor (+1 serie en load); límites — perExerciseCap/sessionLimitsForArm; equipo — armEquipmentAllows; lesiones — armInjuryVolumeFactor/armInjuryRepsCap.',
  'Кю: armExerciseWhy (если есть), иначе technique каталога ARM. Пулы — ARM_CORRECTIONS/poolWithTopup.':
    'Indicación: armExerciseWhy (si existe), si no, la técnica del catálogo ARM. Pooles — ARM_CORRECTIONS/poolWithTopup.',
  'Оборудование: [{0}] — упражнения вне списка отфильтрованы.':
    'Equipo: [{0}] — se filtran los ejercicios fuera de la lista.',
  'Нумерация недель с {0}.': 'Numeración de semanas desde {0}.',
  'Неделя {0} ({1}/{2}): фаза {3} — {4} (практика/эвристика).':
    'Semana {0} ({1}/{2}): fase {3} — {4} (práctica/heurística).',
  'Упражнений урезано до лимита сессии {0} (sessionLimitsForArm; снято {1}).':
    'Ejercicios recortados hasta el límite de sesión {0} (sessionLimitsForArm; quitados {1}).',
  'Сеты урезаны до лимита сессии {0} (sessionLimitsForArm).':
    'Series recortadas hasta el límite de sesión {0} (sessionLimitsForArm).',
  'Итого: упражнений {0}/{1}, сетов {2}/{3} (уровень {4}{5}).':
    'Total: ejercicios {0}/{1}, series {2}/{3} (nivel {4}{5}).',
  'Холд: {0} с — holdSeconds из ARM_CORRECTIONS либо практика 10 с.':
    'Sostén: {0} s — holdSeconds de ARM_CORRECTIONS o la práctica de 10 s.',
  'Переданный снапшот правил не относится к WAF.': 'La instantánea de reglas pasada no pertenece a WAF.',
  'Нужен непустой ID заявки.': 'Se necesita un ID de solicitud no vacío.',
  'Вес тела должен быть положительным конечным числом.': 'El peso corporal debe ser un número finito positivo.',
  'В заявке нужно указать левую или правую руку.': 'La solicitud debe indicar la mano izquierda o derecha.',
  'Возраст участника вне представленных возрастных категорий WAF.':
    'La edad del participante está fuera de las categorías de edad WAF presentadas.',
  'Запрошенной категории {0} нет в снапшоте.': 'La categoría solicitada {0} no está en la instantánea.',
  'Запрошенная категория {0} не соответствует полу, возрасту или Para-классу.':
    'La categoría solicitada {0} no corresponde al sexo, la edad o la clase Para.',
  'Подходящая категория WAF в снапшоте не представлена.':
    'No se presenta una categoría WAF adecuada en la instantánea.',
  'Правило мульти-зачёта 1.4.7 разрешает выбранную категорию.':
    'La regla de clasificación múltiple 1.4.7 permite la categoría seleccionada.',
  'Правило мульти-зачёта 1.4.7 не разрешает выбранную категорию.':
    'La regla de clasificación múltiple 1.4.7 no permite la categoría seleccionada.',
  'Время старта должно быть корректной ISO-датой.': 'La hora de inicio debe ser una fecha ISO válida.',
  'Записи взвешивания нет; для допуска нужно зафиксированное взвешивание.':
    'No hay registro de pesaje; para la elegibilidad se necesita un pesaje registrado.',
  'Статус одобренных весов неизвестен.': 'El estado de básculas aprobadas es desconocido.',
  'Статус поправки на одежду неизвестен.': 'El estado de la compensación por ropa es desconocido.',
  'Статус учёта искусственных конечностей неизвестен.':
    'El estado de la consideración de extremidades artificiales es desconocido.',
  'Время взвешивания должно быть корректной ISO-датой.': 'La hora del pesaje debe ser una fecha ISO válida.',
  'Окно взвешивания нельзя проверить без корректного времени старта.':
    'La ventana de pesaje no se puede comprobar sin una hora de inicio válida.',
  'Взвешивание должно быть за {0}–{1} ч до старта.': 'El pesaje debe ser {0}–{1} h antes del inicio.',
  'Взвешивание за {0} ч до старта.': 'Pesaje {0} h antes del inicio.',
  'Вес на взвешивании должен быть положительным конечным числом.':
    'El peso en el pesaje debe ser un número finito positivo.',
  'Весы на взвешивании отмечены как одобренные.': 'La báscula del pesaje está marcada como aprobada.',
  'WAF требует одобренные весы.': 'WAF exige básculas aprobadas.',
  'Поправка на одежду нулевая, как требуется.': 'La compensación por ropa es cero, como se exige.',
  'Поправка на одежду неизвестна.': 'La compensación por ropa es desconocida.',
  'WAF {0} не допускает поправку на одежду.': 'WAF {0} no permite compensación por ropa.',
  'Учёт искусственных конечностей зафиксирован.': 'La consideración de extremidades artificiales está registrada.',
  'Учёт искусственных конечностей неизвестен.': 'La consideración de extremidades artificiales es desconocida.',
  'Искусственные конечности должны быть отмечены как включённые.':
    'Las extremidades artificiales deben marcarse como incluidas.',
  'Измеренный вес попадает в категорию {0}.': 'El peso medido entra en la categoría {0}.',
  'Измеренный вес не попадает в категорию {0}.': 'El peso medido no entra en la categoría {0}.',
  'Весовую категорию нельзя выбрать без корректной категории.':
    'No se puede seleccionar una categoría de peso sin una categoría válida.',
  'Слабые зоны не выявлены — баланс': 'Sin zonas débiles identificadas — equilibrio',
  'VBT — стоп: потеря {0}%': 'VBT — stop: pérdida del {0}%',
  'VBT — предупреждение: потеря {0}%': 'VBT — advertencia: pérdida del {0}%',
  'VBT — норма: {0}%': 'VBT — normal: {0}%',
  'MRV бокового давления {0} — низкий (плечевой сустав), кап 3/нед первые 4 нед':
    'MRV de presión lateral {0} — bajo (articulación del hombro), tope 3/sem las primeras 4 sem',
  'Стол: план не подключён — доля столовых сессий не оценена (подключи план из Арм-конструктора)':
    'Mesa: plan no conectado — no se evaluó la proporción de sesiones de mesa (conecta un plan del Constructor de pulso)',
  'Сессии стола {0}% <30% — для армрестлинга мало стола (Кузнецов VIII ≥50%)':
    'Sesiones de mesa {0}% <30% — poco trabajo de mesa para armwrestling (Kuznetsov VIII ≥50%)',
  'Сессии стола {0}% ≥50% — норма': 'Sesiones de mesa {0}% ≥50% — normal',
  'Сессии стола {0}% — норма': 'Sesiones de mesa {0}% — normal',
  '; спортивная работа {0} — без капа': '; trabajo deportivo {0} — sin tope',
  'Сухожилия: план не подключён — недельная нагрузка не оценена (подключи план из Арм-конструктора)':
    'Tendones: plan no conectado — no se evaluó la carga semanal (conecta un plan del Constructor de pulso)',
  'Кондиционирование сухожилий {0} > {1} (эвристика уровня){2}':
    'Acondicionamiento de tendones {0} > {1} (heurística de nivel){2}',
  'Кондиционирование сухожилий {0}/{1} — в допуске{2}': 'Acondicionamiento de tendones {0}/{1} — dentro del límite{2}',
  'Асимметрия L/R {0}% ≥12% — критично (кап 12.47% элита)': 'Asimetría L/R {0}% ≥12% — crítico (tope élite 12.47%)',
  'Асимметрия L/R {0}% ≥7% — добавить слабую сторону (Bezkorovainyi)':
    'Asimetría L/R {0}% ≥7% — añadir el lado débil (Bezkorovainyi)',
  'Асимметрия L/R {0}% — в допуске <7%': 'Asimetría L/R {0}% — dentro del límite <7%',
  'Точка бокового давления выбрана, но план не подключён — объём бокового давления не оценён, контроль плечевого сустава недоступен (подключи план из Арм-конструктора)':
    'El punto de presión lateral está seleccionado, pero el plan no está conectado — no se evaluó el volumen de presión lateral, control de la articulación del hombro no disponible (conecta un plan del Constructor de pulso)',
  'План не подключён — оценка side-объёма и humerus/баланса недоступна (подключи план из Арм-конструктора)':
    'Plan no conectado — evaluación de side-volumen y húmero/equilibrio no disponible (conecta un plan del Constructor de pulso)',
  'Механизм-ориентированная модель: сустав/сухожилие/баланс — с уровнями, без общего score':
    'Modelo orientado a mecanismos: articulación/tendón/equilibrio — con niveles, sin score global',
  '{0}: твой {1}° вне {2}-{3}° → {4}': '{0}: tu {1}° está fuera de {2}-{3}° → {4}',
  '{0}: {1} кг (сингл{2})': '{0}: {1} kg (repetición única{2})',
  '{0}: {1} кг ({2}+RIR{3} — вне окна Эпли, ориентир)':
    '{0}: {1} kg ({2}+RIR{3} — fuera de la ventana de Epley, referencia)',
  '{0}: {1} кг × {2} @RIR{3} → e1RM {4} кг{5}': '{0}: {1} kg × {2} @RIR{3} → e1RM {4} kg{5}',
  '{0}: холд {1} кг × {2} с → максимум {3} кг': '{0}: sostén {1} kg × {2} s → máximo {3} kg',
  'grip_crush: CoC {0} → {1} кг (оценка по ступени, не замер)':
    'grip_crush: CoC {0} → {1} kg (estimación por escalón, no medición)',
  'Калибровка: нет замеров — веса остаются «по RIR».': 'Calibración: sin mediciones — los pesos siguen «por RIR».',
  'grip_support: min(RT {0}, Axle {1}) = {2} кг — один пул, безопасный минимум':
    'grip_support: min(RT {0}, Axle {1}) = {2} kg — un solo pool, mínimo seguro',
  'Калибровка: замеры не распознаны (нужны вес и повторы/холд).':
    'Calibración: mediciones no reconocidas (se necesitan peso y repeticiones/sostén).',
  'Уровень по тестам: {0} (средний балл {1}).': 'Nivel por pruebas: {0} (puntuación media {1}).',
  'Все замеры — оценочные (высокие повторы/ступени): перепроверьте на 5–8 повторах.':
    'Todas las mediciones son estimaciones (repeticiones/escalones altos): vuelve a comprobar con 5–8 repeticiones.',
  '{0}: CoC — нужен уровень эспандера, вес не калибрует':
    '{0}: CoC — se necesita el nivel del gripper, el peso no calibra',
  '{0}: холд ≠ сингл — вес не калибрует': '{0}: sostén ≠ single — el peso no calibra',
  '{0}: нет правила калибровки из теста': '{0}: no hay regla de calibración a partir de la prueba',
  'Из тестовой недели: замеров {0}, пропущено {1}.': 'De la semana de prueba: mediciones {0}, omitidas {1}.',
  'Сгибание кисти (ремень/штанга)': 'Flexión de muñeca (correa/barra)',
  '1 подход 5–8 повт @RIR 2': '1 serie de 5–8 repeticiones @RIR 2',
  'Пронация — холд на блоке': 'Pronación — sostén en el bloque',
  'холд до отказа, 10–20 с': 'sostén hasta el fallo, 10–20 s',
  'Кисть — cup-холд': 'Muñeca — cup-hold',
  'холд 10–20 с на рабочем весе': 'sostén 10–20 s con el peso de trabajo',
  '1 сингл (максимум)': '1 single (máximo)',
  'Щипок (plate pinch)': 'Pinza (plate pinch)',
  'Боковое давление': 'Presión lateral',
  '1 сингл или 3–5 повт': '1 single o 3–5 repeticiones',
  'Эспандер CoC': 'Pinza CoC',
  'закрытый уровень (0…4)': 'nivel cerrado (0…4)',
  'Тяжёлых хвата уже 2/нед — третий запрещён (CNS). Только RPE≤7.':
    'Ya hay 2 sesiones pesadas de agarre/sem — la tercera está prohibida (CNS). Solo RPE≤7.',
  'CNS-лимит: 2 тяжёлых хвата/нед исчерпан.': 'Límite CNS: 2 sesiones pesadas de agarre/sem agotado.',
  'С тяжёлых тяг прошло <24ч — хват перенести (минимум 24ч).':
    'Han pasado <24 h desde las tracciones pesadas — traslada el agarre (mínimo 24 h).',
  'Разнос grip ↔ тяги: минимум 24ч.': 'Separación grip ↔ tracciones: mínimo 24 h.',
  'Max-сингл + max-hold в один день при суставной боли — запретить одно, RPE→7.':
    'Max single + max hold en un día con dolor articular — prohibir uno, RPE→7.',
  'High-intensity комбинация при боли запрещена.': 'La combinación de alta intensidad está prohibida con dolor.',
  'Max-сингл + max-hold в один день — высокая CNS-цена, следить за суставами.':
    'Max single + max hold en un día — alto coste CNS, vigilar las articulaciones.',
  '3+ сессий спад подряд — делоад: −40% объёма, RPE≤6, без максимумов.':
    '3+ sesiones de caída seguidas — descarga: −40% volumen, RPE≤6, sin máximos.',
  'Накопленная CNS-усталость — делоад.': 'Fatiga acumulada del CNS — descarga.',
  'Суставная боль: тяжёлый запрещён, только объём RPE7.': 'Dolor articular: prohibido lo pesado, solo volumen RPE7.',
  'Боль — не тренировать сквозь (только объём).': 'Dolor — no entrenar a través de él (solo volumen).',
  'CNS-допуск: тяжёлый хват разрешён.': 'Permiso CNS: agarre pesado permitido.',
  'CNS-допуск: лимиты не превышены.': 'Permiso CNS: límites no superados.',
  'CNS: в дневнике уже {0} тяжёлых (RPE≥8) за 7 дней — план облегчён ×0.8, максимумы запрещены.':
    'CNS: el diario ya tiene {0} sesiones pesadas (RPE≥8) en 7 días — plan aligerado ×0.8, máximos prohibidos.',
  делод: 'descarga',
  'тейпер/пик': 'taper/pico',
  '⊘ {0} — нед {1} {2}, пропуск': '⊘ {0} — sem {1} {2}, omitido',
  '⚠ {0} — нет в каталоге': '⚠ {0} — no está en el catálogo',
  '⚠ {0} — нет сессии (нед {1})': '⚠ {0} — sin sesión (sem {1})',
  '⊘ {0} уже есть в {1} (нед {2})': '⊘ {0} ya está en {1} (sem {2})',
  '⊘ {0} превысит budget {1} (нед {2}: {3}+{4})': '⊘ {0} superará el budget {1} (sem {2}: {3}+{4})',
  '⊘ {0} — сессии переполнены ({1}, нед {2})': '⊘ {0} — sesiones llenas ({1}, sem {2})',
  '⊘ {0} уже есть в {1} (фолбэк, нед {2})': '⊘ {0} ya está en {1} (fallback, sem {2})',
  техника: 'técnica',
  'Армлифтинг-коррекция @{0}%{1}': 'Corrección de armlifting @{0}%{1}',
  'Коррекция слабого звена хвата: {0} {1}×{2} ({3})': 'Corrección del eslabón débil del agarre: {0} {1}×{2} ({3})',
  '{0} · часть 2: {1} сета': '{0} · parte 2: {1} series',
  'Вторая часть коррекции: {0} сетов > капа {1}, остаток на {2}':
    'Segunda parte de la corrección: {0} series > tope {1}, resto a {2}',
  '↔ {0}: {1} сетов > капа {2} — {3} на {4}': '↔ {0}: {1} series > tope {2} — {3} a {4}',
  '⚠ {0}: {1} сетов > капа {2} — урезано до {3} (нет места под второй гриппер)':
    '⚠ {0}: {1} series > tope {2} — recortado a {3} (sin espacio para un segundo gripper)',
  '✓ {0} → {1} {2}×{3} @{4}кг (нед {5})': '✓ {0} → {1} {2}×{3} @{4}kg (sem {5})',
  'Армлифтинг-диагностика: инъецировано {0} коррекций хвата':
    'Diagnóstico de armlifting: inyectadas {0} correcciones de agarre',
  'Порядок в дне: {0}': 'Orden en el día: {0}',
  'Отрыв локтя': 'Despegue del codo',
  'давление через подушку, локоть — якорь': 'presión a través de la almohadilla, codo como ancla',
  'Плечо за центр': 'Hombro pasado el centro',
  'кор-якорь + тяга на себя, не валиться': 'anclaje del core + tirar hacia ti, no caerse',
  'Потеря peg': 'Pérdida del peg',
  'свободная рука на peg до Stop': 'mano libre en el peg hasta Stop',
  'Срыв хвата': 'Resbalón de agarre',
  'containment + cup, strap-сессия заранее': 'containment + cup, sesión de correa con antelación',
  'Фальстарт-риск': 'Riesgo de salida falsa',
  'старт только по Go': 'inicio solo con Go',
  '{0}: нет данных — оцени 0–3.': '{0}: sin datos — valora 0–3.',
  'Слипы чистые — готовь strap заранее (нейтральный слип → лямка).':
    'Resbalones limpios — prepara la correa con antelación (resbalón neutral → correa).',
  'Слипы в проигрыше — фол-риск: не срываться уходя (>2/3 = фол+поражение), лучше ремень по процедуре.':
    'Resbalones perdiendo — riesgo de falta: no soltarse al salir (>2/3 = falta+derrota), mejor correa según procedimiento.',
  'Слипы смешанные — раздели: чистые → strap-готовность, losing → дисциплина.':
    'Resbalones mixtos — sepáralos: limpios → preparación de correa, losing → disciplina.',
  'Слипов в журнале нет.': 'Sin resbalones en el registro.',
  'Фол-рейт {0}/схватку{1}': 'Tasa de faltas {0}/combate{1}',
  'Фол-профиль: {0} {1}{2}': 'Perfil de faltas: {0} {1}{2}',
  'Палец (большой)': 'Dedo (pulgar)',
  Перепонка: 'Membrana interdigital',
  Запястье: 'Muñeca',
  'Локоть снаружи': 'Codo externo',
  'Локоть внутри': 'Codo interno',
  Плечо: 'Hombro',
  'Большой болит: щипок стоп, support и crush можно': 'Duele el pulgar: parar pinza, support y crush se pueden',
  'Перепонка болит: широкий щипок стоп, Hub и support можно':
    'Duele la membrana: parar pinza amplia, Hub y support se pueden',
  'Запястье болит: толстый гриф стоп, лёгкие экстензоры и crush можно':
    'Duele la muñeca: parar barra gruesa, extensores ligeros y crush se pueden',
  'Локоть снаружи: пронация и crush под вопросом, лёгкий support можно':
    'Codo externo: pronación y crush en duda, support ligero se puede',
  'Локоть внутри: сгибатели и щипок стоп, экстензоры можно':
    'Codo interno: parar flexores y pinza, extensores se pueden',
  'Плечо болит: тяги сверху стоп, низкие carries можно':
    'Duele el hombro: parar tracciones por arriba, carries bajos se pueden',
  онемение: 'entumecimiento',
  отёк: 'hinchazón',
  'ночная боль': 'dolor nocturno',
  'Стоп: {0} — к врачу, хват не грузить': 'Stop: {0} — al médico, no cargar el agarre',
  'Зоны боли не отмечены': 'Zonas de dolor no marcadas',
  'дисциплина совпадает': 'la disciplina coincide',
  'гибрид подходит частично': 'el híbrido encaja parcialmente',
  'чужая дисциплина': 'otra disciplina',
  'уровень подходит': 'el nivel encaja',
  'уровень выше требуемого': 'nivel por encima del requerido',
  'уровень ниже требуемого': 'nivel por debajo del requerido',
  'длина 1-в-1 ({0} нед)': 'duración 1 a 1 ({0} sem)',
  'длина рядом ({0} vs {1})': 'duración cercana ({0} vs {1})',
  'длина далеко ({0} vs {1})': 'duración lejana ({0} vs {1})',
  'частота совпадает': 'la frecuencia coincide',
  'есть тейпер под пик': 'hay taper para el pico',
  'объёмная база': 'base de volumen',
  кабель: 'polea',
  блок: 'bloque de poleas',
  'нужен регулируемый блок': 'se necesita bloque de poleas regulable',
  эспандер: 'pinza de mano',
  хват: 'agarre',
  'желателен эспандер/хват': 'deseable pinza/agarre',
  'crush-фокус': 'enfoque crush',
  'Цикл не найден.': 'Ciclo no encontrado.',
  '{0}: {1} нед, {2}×/нед, {3}. {4} Делоад: {5}': '{0}: {1} sem, {2}×/sem, {3}. {4} Descarga: {5}',
  'Нет недель.': 'Sin semanas.',
  'Симуляция старта': 'Simulación de competición',
  'Нет рабочей недели под протокол.': 'Sin semana de trabajo para el protocolo.',
  'Нет {0}-упражнения для протокола.': 'Sin ejercicio {0} para el protocolo.',
  'Нет упражнения {0} в каталоге.': 'Sin ejercicio {0} en el catálogo.',
  'Протокол пережима в пике: 3×3 удержание 8–12с, 1 макс-попытка главным событием.':
    'Protocolo overcrush en el pico: 3×3 sostén 8–12 s, 1 intento máximo como evento principal.',
  'Протокол негативов: 4×3, эксцентрик 5с.': 'Protocolo de negativas: 4×3, excéntrica de 5 s.',
  'Grip-протокол: пережим вместо «{0}» ({1}, нед {2}).': 'Protocolo grip: overcrush en lugar de «{0}» ({1}, sem {2}).',
  'Grip-протокол: негативы вместо «{0}» ({1}, нед {2}).': 'Protocolo grip: negativas en lugar de «{0}» ({1}, sem {2}).',
  'Потеря ≥{0}% — стоп, риск tendon, снизить вес': 'Pérdida ≥{0}% — stop, riesgo de tendón, bajar el peso',
  'Потеря {0}–{1}% — на грани, +1 день отдыха': 'Pérdida {0}–{1}% — al límite, +1 día de descanso',
  'Потеря {0}% — в допуске (<{1}%)': 'Pérdida {0}% — dentro del límite (<{1}%)',
  'Введи скорость (м/с) для двух подходов — loss считается между 1-м и 2-м':
    'Introduce la velocidad (m/s) para dos series — el loss se calcula entre la 1.ª y la 2.ª',
  'Замер 1 есть — сделай 2-й подход и введи скорость, loss посчитается между ними':
    'La medición 1 está lista — haz la 2.ª serie e introduce la velocidad, el loss se calculará entre ambas',
  База: 'Base',
  Сила: 'Fuerza',
  Пик: 'Pico',
  Переход: 'Transición',
  'база (гипертрофия)': 'base (hipertrofia)',
  сила: 'fuerza',
  пик: 'pico',
  переход: 'transición',
  тяж: 'pesado',
  техник: 'técnica',
  памп: 'bombeo',
  Тест: 'Prueba',
  лёг: 'ligero',
  'Арм-план': 'Plan ARM',
  'Цикл: {0}': 'Ciclo: {0}',
  'Фаза года «{0}»: {1}': 'Fase del año «{0}»: {1}',
  'Блок: {0} ({1} нед)': 'Bloque: {0} ({1} sem)',
  '{0} · приоритет {1}': '{0} · prioridad {1}',
  'Арм-макро {0} нед: {1}': 'Macro ARM {0} sem: {1}',
  'Годовой блок «{0}» → цикл {1} ({2} нед, {3})': 'Bloque anual «{0}» → ciclo {1} ({2} sem, {3})',
  'Годовой блок «{0}» → цикл {1}': 'Bloque anual «{0}» → ciclo {1}',
  'Объём +{0} @65-70%': 'Volumen +{0} @65-70%',
  'Стресс-контроль: {0}, изометрия': 'Control de estrés: {0}, isometría',
  'Техника 8-12 @60-65%': 'Técnica 8-12 @60-65%',
  'Спец-блок {0} нед: {1} · дни {2}': 'Bloque spec {0} sem: {1} · días {2}',
  'Нет точек — спец-блок не нужен': 'Sin puntos — no se necesita bloque spec',
  'Делоад суперматча: {0}×{1}с, объём −40%.': 'Descarga de supermatch: {0}×{1} s, volumen −40%.',
  'Суперматч: {0} раундов × {1}с / отдых {2}с. Пин-холды в слабом углу + скорость.':
    'Supermatch: {0} rondas × {1} s / descanso {2} s. Pin-holds en el ángulo débil + velocidad.',
  'Объём ×{0}': 'Volumen ×{0}',
  'Side → изометрия': 'Side → isometría',
  'Дневник в норме — план без изменений.': 'Diario normal — plan sin cambios.',
  'точка срыва': 'punto de fallo',
  'релевантный тест ({0})': 'test relevante ({0})',
  мобильность: 'movilidad',
};

export default DICT;
