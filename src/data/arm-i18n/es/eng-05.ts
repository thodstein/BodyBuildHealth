/** ARM ES словарь — партиция eng-05. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  Техника: 'Técnica',
  'Делод и разгрузка': 'Descarga y alivio',
  'Стол и силовая работа': 'Mesa y trabajo de fuerza',
  'Риски и травмы': 'Riesgos y lesiones',
  Восстановление: 'Recuperación',
  'Старт и взвешивание': 'Inicio y pesaje',
  'контекст: Wikipedia Arm wrestling + практика ARM-методики':
    'contexto: Wikipedia Arm wrestling + práctica de la metodología ARM',
  'Старт: до команды': 'Inicio: antes de la orden',
  'Плечо над кистью, локоть под столом, корпус за рукой — до Ready…Go.':
    'Hombro sobre la muñeca, codo bajo la mesa, torso detrás del brazo — antes de Ready…Go.',
  'На старте не рвись рывком: сначала зацеп и постановка хвата, потом давление.':
    'No arranques con un tirón: primero el enganche y la colocación de la mano, después la presión.',
  'Глубокий зацеп, большой палец закрыт, запястье нейтрально (arm-technique-curriculum.engine.ts).':
    'Enganche profundo, pulgar cerrado, muñeca neutra (arm-technique-curriculum.engine.ts).',
  'Hook (внутренняя техника)': 'Hook (técnica interior)',
  'Вход — супинацией и сгибанием кисти (cup), а не пронацией.':
    'Entrada — con supinación y flexión de muñeca (cup), no con pronación.',
  'Локоть близко, тяни корпусом и спиной (back pressure), не отпускай зацеп.':
    'Codo cerca, tira con el torso y la espalda (back pressure), no sueltes el enganche.',
  'Держи кисть закрытой: супинация + cup — база hook.': 'Mantén la mano cerrada: supinación + cup es la base del hook.',
  'Toproll (наружная техника)': 'Toproll (técnica exterior)',
  'Поднимай risers и разворачивай кисть (pronation), не теряя зацеп.':
    'Sube los risers y gira la mano (pronation) sin perder el enganche.',
  'Локоть на месте, тяни к себе-вниз; зацеп пальцами — часть давления.':
    'Codo en su sitio, tira hacia ti y abajo; el enganche de dedos es parte de la presión.',
  'Toproll — рычаг кисти против более сильного соперника.':
    'Toproll es una palanca de muñeca contra un rival más fuerte.',
  'Press (дожим корпусом)': 'Press (remate con el torso)',
  'Дави вбок/перпендикулярно с локтем на подушке, плавный налив вместо рывка.':
    'Presiona hacia el lado/perpendicularmente con el codo en la almohadilla, un vertido suave en lugar de un tirón.',
  'Корпус уходит за руку (за кисть) — не жми «через руку», когда плечо впереди кисти.':
    'El torso pasa detrás del brazo (detrás de la muñeca) — no presiones “a través del brazo” cuando el hombro está delante de la muñeca.',
  'Входи в press из выигранной позиции; в проигрыше лучше сдать, чем тянуть через боль.':
    'Entra al press desde una posición ganada; si vas perdiendo, es mejor ceder que tirar a través del dolor.',
  'Cupping (сгибание кисти к себе)': 'Cupping (flexión de muñeca hacia ti)',
  'Закрывай кисть пальцами к себе и удерживай cup под тягой соперника.':
    'Cierra la mano con los dedos hacia ti y mantén el cup contra el tirón del rival.',
  'Открытая кисть теряет рычаг: cup тренируй вместе с хватом и большим пальцем.':
    'Una mano abierta pierde la palanca: entrena el cup junto con el agarre y el pulgar.',
  'Pronation (вращение внутрь)': 'Pronation (rotación hacia dentro)',
  'Вращай кисть внутрь через предплечье — вход в toproll и удержание накрытия.':
    'Gira la mano hacia dentro a través del antebrazo — entrada al toproll y mantenimiento de la cobertura.',
  'Не разворачивайся корпусом раньше кисти: сначала pronation, потом тяга.':
    'No gires el torso antes que la mano: primero pronation, después el tirón.',
  'Supination (вращение наружу)': 'Supination (rotación hacia fuera)',
  'Супинируй кисть и одновременно закрывай cup — вход в hook.':
    'Supina la mano y cierra el cup al mismo tiempo — la entrada al hook.',
  'Слабая супинация разворачивает hook в toproll соперника; тренируй отдельно.':
    'Una supinación débil convierte el hook en el toproll del rival; entrénala aparte.',
  'Rising (подъём кисти и пальцев)': 'Rising (elevación de la muñeca y los dedos)',
  'Поднимай костяшки/пальцы выше — высота кисти решает рычаг в toproll.':
    'Sube más los nudillos/dedos — la altura de la mano decide la palanca en el toproll.',
  'Rising держи вместе с pronation: разворот без подъёма теряет зацеп.':
    'Mantén el rising junto con la pronation: la rotación sin elevación pierde el enganche.',
  'Side pressure и back pressure': 'Side pressure y back pressure',
  'Side pressure — давление вбок; back pressure — тяга на себя корпусом и спиной.':
    'Side pressure es presión hacia el lado; back pressure es tirar hacia ti con el torso y la espalda.',
  'Сначала выиграй позицию кисти/корпуса, потом добавляй бок; в проигрыше не дожимай через боль.':
    'Primero gana la posición de mano/torso, luego añade lado; si vas perdiendo, no fuerces a través del dolor.',
  'Posting (упор в стол)': 'Posting (apoyo en la mesa)',
  'Держи posting-линию: кисть выше, дави в стол, локоть внутрь.':
    'Mantén la línea de posting: mano más alta, presiona hacia la mesa, codo hacia dentro.',
  'Не теряй posting под нагрузкой — иначе кисть разворачивают, а плечо уходит вперёд.':
    'No pierdas el posting bajo carga — si no, te giran la mano y el hombro se va hacia delante.',
  'Полный делод': 'Descarga completa',
  'Неделя разгрузки по плану ARM: weekMult 0.6 → объём −40% к рабочей неделе (arm-builder.engine.ts).':
    'Semana de descarga del plan ARM: weekMult 0.6 → volumen −40% respecto a una semana de trabajo (arm-builder.engine.ts).',
  'Частота сессий сохраняется, но стол лёгкий или без живого стола; техника и сухожилия важнее цифры.':
    'Se mantiene la frecuencia de sesiones, pero la mesa es ligera o sin mesa en vivo; la técnica y los tendones importan más que el número.',
  'В базовом ARM-билдере делод — по расписанию фаз плана (обычно каждая 4-я неделя; для 50+ — каждая 3-я; в пиковых целях — своя карта; distributeArmPhases, arm-builder.engine.ts) — сверяйтесь с планом.':
    'En el constructor ARM base la descarga sigue el calendario de fases del plan (normalmente cada 4.ª semana; para 50+ cada 3.ª; los objetivos de pico tienen su propio mapa; distributeArmPhases, arm-builder.engine.ts) — consulta tu plan.',
  'практика ARM-методики (arm-builder.engine.ts: weekMult 0.6, distributeArmPhases deloadEvery 4/3; arm-methodology.ts: делод −40%)':
    'práctica de la metodología ARM (arm-builder.engine.ts: weekMult 0.6, distributeArmPhases deloadEvery 4/3; arm-methodology.ts: descarga −40%)',
  'Мини-делод: объём −40%': 'Mini-descarga: volumen −40%',
  'Если полная разгрузочная неделя не вписывается: одна неделя с объёмом −40% (weekMult 0.6, arm-builder.engine.ts).':
    'Si una semana completa de descarga no encaja: una semana con volumen −40% (weekMult 0.6, arm-builder.engine.ts).',
  'Убери тяжёлый стол и отказные подходы, сохрани технику и лёгкий кровоток; затем возвращайся к плану.':
    'Quita la mesa pesada y las series al fallo, conserva la técnica y un flujo sanguíneo ligero; después vuelve al plan.',
  'Практика ArmProgress (arm-methodology.ts): лёгкая неделя с −⅓ объёма и без живого стола — тоже допустимый вариант.':
    'Práctica de ArmProgress (arm-methodology.ts): una semana ligera con −⅓ de volumen y sin mesa en vivo también es una opción válida.',
  'практика ARM-методики (arm-builder.engine.ts: weekMult 0.6; arm-methodology.ts: −⅓ ArmProgress)':
    'práctica de la metodología ARM (arm-builder.engine.ts: weekMult 0.6; arm-methodology.ts: −⅓ ArmProgress)',
  'Удержание без делода': 'Mantenimiento sin descarga',
  'Если делод не нужен: одну неделю не повышай вес и объём, держи RIR с запасом.':
    'Si no hace falta descarga: durante una semana no subas peso ni volumen, mantén RIR con margen.',
  'При жёлтой готовности — мягкий срез объёма (arm-adaptive-taper.engine.ts, arm-diary-autoreg.engine.ts), без героизма.':
    'Con preparación amarilla, un recorte suave de volumen (arm-adaptive-taper.engine.ts, arm-diary-autoreg.engine.ts), sin heroicidades.',
  'Делод — инструмент управления усталостью, а не обязательный стимул (arm-methodology.ts).':
    'La descarga es una herramienta de gestión de la fatiga, no un estímulo obligatorio (arm-methodology.ts).',
  'практика ARM-методики (arm-builder.engine.ts, arm-adaptive-taper.engine.ts, arm-methodology.ts)':
    'práctica de la metodología ARM (arm-builder.engine.ts, arm-adaptive-taper.engine.ts, arm-methodology.ts)',
  'Стол + силовая работа': 'Mesa + trabajo de fuerza',
  'Тренировка = table time + силовая работа; это две части подготовки, а не «или-или» (контекст Wikipedia).':
    'Entrenamiento = table time + trabajo de fuerza; son dos partes de la preparación, no un «o lo uno o lo otro» (contexto de Wikipedia).',
  'Ориентир ARM-методики: ≥50% тренировок — стол (Кузнецов VIII, arm-table.engine.ts, arm-diagnostics-hub.engine.ts), остальное — зал и восстановление.':
    'Referencia de la metodología ARM: ≥50% de los entrenamientos son mesa (Kuznetsov VIII, arm-table.engine.ts, arm-diagnostics-hub.engine.ts), el resto es gimnasio y recuperación.',
  'Эмпирических исследований именно армрестлинга мало — значительная часть рекомендаций остаётся практикой (Wikipedia «Arm wrestling»).':
    'Hay poca investigación empírica sobre el armwrestling en sí — una parte significativa de las recomendaciones sigue siendo práctica (Wikipedia «Arm wrestling»).',
  'практика ARM-методики (arm-table.engine.ts, arm-methodology.ts); эмпирических исследований спорта мало (Wikipedia «Arm wrestling»)':
    'práctica de la metodología ARM (arm-table.engine.ts, arm-methodology.ts); la investigación empírica del deporte es escasa (Wikipedia «Arm wrestling»)',
  'Волна стола 3/2/1': 'Ola de mesa 3/2/1',
  'Периодизация Кузнецова 3/2/1: 3 умеренные недели (50–75%), 2 тяжёлые (75–100%), 1 стрессовая (100–125%) — arm-table.engine.ts.':
    'Periodización de Kuznetsov 3/2/1: 3 semanas moderadas (50–75%), 2 pesadas (75–100%), 1 de estrés (100–125%) — arm-table.engine.ts.',
  'В делод-неделю стол лёгкий или без живого стола — не копируй стрессовую неделю.':
    'En semana de descarga la mesa es ligera o sin mesa en vivo — no copies la semana de estrés.',
  'практика ARM-методики (arm-table.engine.ts: Кузнецов VIII, волна 3/2/1)':
    'práctica de la metodología ARM (arm-table.engine.ts: Kuznetsov VIII, ola 3/2/1)',
  'Партнёры и позиции': 'Compañeros y posiciones',
  'Меняй партнёров и стили (hook / toproll / press), чтобы не выжигать одну позицию (arm-regimen.engine.ts).':
    'Varía compañeros y estilos (hook / toproll / press) para no quemar una sola posición (arm-regimen.engine.ts).',
  'Спарринги — не на 100% каждую сессию; техническая работа и постановка важнее победы в зале (arm-table-iq.engine.ts).':
    'Los sparrings no son al 100% en cada sesión; el trabajo técnico y la colocación importan más que ganar en el gimnasio (arm-table-iq.engine.ts).',
  'Новичку — сначала техника, разминка и лёгкий стол; тяжёлые спарринги и heavy singles не с первой недели (arm-regimen.engine.ts, arm-warmup.engine.ts).':
    'Para un principiante — primero técnica, calentamiento y mesa ligera; sparrings pesados y heavy singles no desde la primera semana (arm-regimen.engine.ts, arm-warmup.engine.ts).',
  'практика ARM-методики (arm-regimen.engine.ts, arm-table-iq.engine.ts, arm-warmup.engine.ts)':
    'práctica de la metodología ARM (arm-regimen.engine.ts, arm-table-iq.engine.ts, arm-warmup.engine.ts)',
  'ACWR высокий — разгрузить стол': 'ACWR alto — descargar la mesa',
  'ACWR в зоне caution/danger (armAcwrZoneFor, пороги из arm-acwr.engine.ts / arm-readiness.engine.ts) — снизить объём стола или сделать делод-неделю.':
    'ACWR en zona caution/danger (armAcwrZoneFor, umbrales de arm-acwr.engine.ts / arm-readiness.engine.ts) — reduce el volumen de mesa o haz una semana de descarga.',
  'Не добавляй новые спарринги и тяжёлый стол, пока готовность и ACWR не вернутся в норму (arm-adaptive-taper.engine.ts).':
    'No añadas nuevos sparrings ni mesa pesada hasta que preparación y ACWR vuelvan a la normalidad (arm-adaptive-taper.engine.ts).',
  'практика ARM-методики (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-adaptive-taper.engine.ts)':
    'práctica de la metodología ARM (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-adaptive-taper.engine.ts)',
  'Армлифтинг: снаряды и хват': 'Armlifting: implementos y agarre',
  'Специфика армлифтинга — имплементы: Axle (аполлон), Saxon, Grandfather Clock (arm-rulebook.ts, Armlifting USA 2026).':
    'La especificidad del armlifting son los implementos: Axle (Apollon), Saxon, Grandfather Clock (arm-rulebook.ts, Armlifting USA 2026).',
  'В армлифтинге доля стола ниже: tableTimeRatio по умолчанию 0.2 против 0.55 в армрестлинге (arm-builder.engine.ts); основной объём — хват, кисть, предплечья.':
    'En armlifting la proporción de mesa es menor: tableTimeRatio por defecto 0.2 frente a 0.55 en armwrestling (arm-builder.engine.ts); el volumen principal es agarre, muñeca y antebrazos.',
  'Протокол попыток бери из конкретного события (arm-rulebook.ts); глобальные правила для всех событий не выдумываются.':
    'Toma el protocolo de intentos del evento concreto (arm-rulebook.ts); no se inventan reglas globales para todos los eventos.',
  'практика ARM-методики (arm-rulebook.ts, arm-builder.engine.ts, arm-exercise-why.ts)':
    'práctica de la metodología ARM (arm-rulebook.ts, arm-builder.engine.ts, arm-exercise-why.ts)',
  'Изометрия сгибателей локтя: отличия армрестлера': 'Isometría de flexores del codo: diferencias del armwrestler',
  'Сравнительное поперечное исследование (PMID 40030076, J Strength Cond Res 2025): 9 национальных/международных армрестлеров против 9 силовых атлетов — у армрестлеров больше гипертрофия предплечья (p=0.005, ES=1.54, большой эффект), без разницы в обхвате руки, мышце бицепса и нормированной толщине дистального сухожилия.':
    'Estudio transversal comparativo (PMID 40030076, J Strength Cond Res 2025): 9 armwrestlers nacionales/internacionales frente a 9 atletas de fuerza — los armwrestlers tenían mayor hipertrofia del antebrazo (p=0.005, ES=1.54, efecto grande), sin diferencia en circunferencia del brazo, músculo bíceps ni espesor normalizado del tendón distal.',
  'Выше пиковый момент в изометрических тестах 3×3 с и 3×20 с (p<0.05, умеренно-большие ES), выше RFD в коротком тесте-1 (p<0.005); сильнее снижение оксигенации бицепса за 20-с тест (p=0.025, ES=0.277 — умеренный эффект).':
    'Mayor par máximo en las pruebas isométricas de 3×3 s y 3×20 s (p<0.05, ES moderados a grandes), mayor RFD en la prueba corta 1 (p<0.005); mayor caída de la oxigenación del bíceps en la prueba de 20 s (p=0.025, ES=0.277 — efecto moderado).',
  'n=9 vs 9 — малая выборка, поперечное сравнение (не причинность): изометрия 3×3 с и 3×20 с и работа на предплечье — разумная часть силовой работы, но перенос на результат не доказан.':
    'n=9 vs 9 — muestra pequeña, comparación transversal (no causalidad): la isometría de 3×3 s y 3×20 s y el trabajo de antebrazo son una parte razonable del trabajo de fuerza, pero la transferencia al rendimiento no está demostrada.',
  'PMID 40030076 — Coletta 2025, Comparative Analysis of Elbow Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and Strength-Trained Athletes (J Strength Cond Res 2025; сравнительное поперечное, n=9 vs 9)':
    'PMID 40030076 — Coletta 2025, Comparative Analysis of Elbow Flexor Morphology, Physiology, and Performance Between Arm Wrestlers and Strength-Trained Athletes (J Strength Cond Res 2025; transversal comparativo, n=9 vs 9)',
  'Спектр травм армрестлинга': 'Espectro de lesiones del armwrestling',
  'Нарративный обзор Moloney 2021 (J Clin Orthop Trauma, PMID 33996446): распространённые травмы армрестлинга; это обзор, а не РКИ.':
    'Revisión narrativa de Moloney 2021 (J Clin Orthop Trauma, PMID 33996446): lesiones frecuentes del armwrestling; es una revisión, no un ECA.',
  'Техника, разминка и управление нагрузкой — практические меры профилактики (практика ARM-методики).':
    'Técnica, calentamiento y gestión de la carga son medidas prácticas de prevención (práctica de la metodología ARM).',
  'PMID 33996446 — Moloney 2021, Injuries associated with arm wrestling: A narrative review (J Clin Orthop Trauma 2021; нарративный обзор, низко-умеренный уровень)':
    'PMID 33996446 — Moloney 2021, Injuries associated with arm wrestling: A narrative review (J Clin Orthop Trauma 2021; revisión narrativa, nivel bajo-moderado)',
  'Перелом медиального надмыщелка (в т.ч. у детей)': 'Fractura del epicóndilo medial (incl. en niños)',
  'Систематический обзор (PMID 35528993, Orthop J Sports Med 2022, уровень доказательности 4) описывает fracture-separation медиального надмыщелка плеча при армрестлинге, включая детей.':
    'Una revisión sistemática (PMID 35528993, Orthop J Sports Med 2022, nivel de evidencia 4) describe la fracture-separation del epicóndilo medial del húmero en armwrestling, incluidos niños.',
  'У подростков — консервативно: без отказов и максимумов в проигрышной позиции; при боли — медицинская оценка (практика ARM-методики).':
    'En adolescentes — conservador: sin fallos ni máximos en posición perdedora; con dolor — evaluación médica (práctica de la metodología ARM).',
  'Перелом плеча': 'Fractura de húmero',
  'Ретроспективная когорта (PMID 29309719, Orthopedics 2018): 9 из 93 закрытых переломов диафиза плеча при консервативном лечении получены на армрестлинге.':
    'Cohorte retrospectiva (PMID 29309719, Orthopedics 2018): 9 de 93 fracturas cerradas del diafisario humeral tratadas de forma conservadora se produjeron en armwrestling.',
  'Все 9 — спиральные переломы дистальной трети; среднее сращение 13.6 недели.':
    'Las 9 fueron fracturas espirales del tercio distal; consolidación media 13.6 semanas.',
  'Это ретроспективные данные, не РКИ; перелом плеча — остановить нагрузку и идти к врачу.':
    'Son datos retrospectivos, no un ECA; una fractura de húmero significa detener la carga e ir al médico.',
  'PMID 29309719 — Humeral Fractures Sustained During Arm Wrestling: A Retrospective Cohort Analysis and Review of the Literature (Orthopedics 2018; ретроспективная когорта)':
    'PMID 29309719 — Humeral Fractures Sustained During Arm Wrestling: A Retrospective Cohort Analysis and Review of the Literature (Orthopedics 2018; cohorte retrospectiva)',
  'Баланс ротаторов плеча': 'Equilibrio de rotadores del hombro',
  'Поперечное исследование (PMID 41696553, Acta Ortop Bras 2026): 17 атлетов международного уровня, изокинетическая динамометрия.':
    'Estudio transversal (PMID 41696553, Acta Ortop Bras 2026): 17 atletas de nivel internacional, dinamometría isocinética.',
  'Оценивали баланс агонист/антагонист ротаторов плеча против норматива 64% (сила) / 66% (мощность).':
    'Se evaluó el equilibrio agonista/antagonista de los rotadores del hombro frente a la referencia de 64% (fuerza) / 66% (potencia).',
  'Для практики: следи за балансом ротаторов и не игнорируй внешнюю ротацию в плане (arm-methodology.ts).':
    'Para la práctica: vigila el equilibrio de rotadores y no ignores la rotación externa en el plan (arm-methodology.ts).',
  'PMID 41696553 — Analysis of Shoulder Rotator Training by Arm Wrestlers (Acta Ortop Bras 2026; поперечное, n=17; норматив 64% сила / 66% мощность)':
    'PMID 41696553 — Analysis of Shoulder Rotator Training by Arm Wrestlers (Acta Ortop Bras 2026; transversal, n=17; referencia 64% fuerza / 66% potencia)',
  'Опасная «break arm» позиция': 'Peligrosa posición «break arm»',
  'Не дожимай, когда плечо уходит впереди кисти (press без ухода корпуса за руку): это опасная зона для плеча (контекст Wikipedia «Arm wrestling»; практика ARM-методики).':
    'No fuerces cuando el hombro se adelanta a la muñeca (press sin que el torso pase detrás del brazo): es la zona peligrosa para el hombro (contexto de Wikipedia «Arm wrestling»; práctica de la metodología ARM).',
  'Держи ось кисть–локоть–плечо; в проигрыше лучше сдать позицию, чем тянуть через боль.':
    'Mantén el eje muñeca–codo–hombro; si vas perdiendo, es mejor ceder la posición que tirar a través del dolor.',
  'Резкая боль, ночная боль или отёк — стоп нагрузки и к врачу (arm-pain-monitor.engine.ts; это не диагноз).':
    'Dolor agudo, dolor nocturno o hinchazón — detén la carga y acude al médico (arm-pain-monitor.engine.ts; esto no es un diagnóstico).',
  'контекст: Wikipedia «Arm wrestling» (break arm position); практика ARM-методики (arm-biomechanics.engine.ts, arm-technique-curriculum.engine.ts, arm-pain-monitor.engine.ts)':
    'contexto: Wikipedia «Arm wrestling» (break arm position); práctica de la metodología ARM (arm-biomechanics.engine.ts, arm-technique-curriculum.engine.ts, arm-pain-monitor.engine.ts)',
  'Новичкам: разминка и стол': 'Para principiantes: calentamiento y mesa',
  'Разминка 8–12 минут: динамика плеч/локтей/кистей, пронация/супинация с резинкой, изометрия у стола 50%; без борьбы на разминке (arm-warmup.engine.ts).':
    'Calentamiento de 8–12 minutos: movilidad dinámica de hombros/codos/muñecas, pronación/supinación con goma, isometría en la mesa al 50%; sin lucha en el calentamiento (arm-warmup.engine.ts).',
  'Новичкам — без heavy singles: заменить объёмом RPE 7 (arm-regimen.engine.ts); side_pressure ≤2 сета первые 4 недели и без 100% спарринга первые 3 месяца (arm-finalize.engine.ts, arm-builder.engine.ts).':
    'Para principiantes — sin heavy singles: sustitúyelos por volumen RPE 7 (arm-regimen.engine.ts); side_pressure ≤2 series las primeras 4 semanas y sin sparring al 100% los primeros 3 meses (arm-finalize.engine.ts, arm-builder.engine.ts).',
  'При острой боли — не тренировочный план, а врач (arm-methodology.ts).':
    'Con dolor agudo — no un plan de entrenamiento, sino el médico (arm-methodology.ts).',
  'практика ARM-методики (arm-warmup.engine.ts, arm-regimen.engine.ts, arm-finalize.engine.ts, arm-methodology.ts)':
    'práctica de la metodología ARM (arm-warmup.engine.ts, arm-regimen.engine.ts, arm-finalize.engine.ts, arm-methodology.ts)',
  'Боль: когда к врачу': 'Dolor: cuándo acudir al médico',
  'Ночная, резкая или стойкая боль — не «терпеть» и не лечить планом: останови нагрузку и обратись к врачу (arm-pain-monitor.engine.ts).':
    'Dolor nocturno, agudo o persistente — no «aguantar» ni tratar con un plan: detén la carga y consulta a un médico (arm-pain-monitor.engine.ts).',
  'Правило 24/48 ч (arm-pain-monitor.engine.ts): утренняя боль хуже дневной — сигнал снизить нагрузку; это не диагноз и не лечение.':
    'Regla 24/48 h (arm-pain-monitor.engine.ts): dolor matutino peor que el diurno es una señal para reducir la carga; esto no es diagnóstico ni tratamiento.',
  'практика ARM-методики (arm-pain-monitor.engine.ts; Silbernagel pain-monitoring model как в BB)':
    'práctica de la metodología ARM (arm-pain-monitor.engine.ts; modelo de monitorización del dolor de Silbernagel como en BB)',
  'Опрос армрестлеров: локоть и hook (самоотчёт)': 'Encuesta a armwrestlers: codo y hook (autoinforme)',
  'Онлайн-опрос 46 соревнующихся армрестлеров (PMID 42741895, J Sports Med Phys Fitness 2026): чаще всего мышечно-связочные травмы 45.6%, переломы 34.8%, вывихи 19.6%; локоть — 54.3%, плечо — 23.9%, кисть — 13.0%.':
    'Encuesta en línea a 46 armwrestlers competitivos (PMID 42741895, J Sports Med Phys Fitness 2026): lo más frecuente fueron lesiones musculoligamentosas 45.6%, fracturas 34.8%, luxaciones 19.6%; codo — 54.3%, hombro — 23.9%, mano — 13.0%.',
  'Hook чаще всего упоминался при травмах (52.2%) и в exploratory-анализе был связан с травмой локтя (Fisher p=0.041; OR 2.5, 95% CI 1.1–5.8, p=0.03); но это самоотчёт, n=46, exploratory — не доказанный фактор риска (независимой клинической/рентген-верификации не было, подгруппы неравномерны).':
    'Hook fue el más mencionado en las lesiones (52.2%) y en el análisis exploratorio se asoció con lesión de codo (Fisher p=0.041; OR 2.5, IC 95% 1.1–5.8, p=0.03); pero es autoinforme, n=46, exploratorio — no un factor de riesgo probado (sin verificación clínica/radiológica independiente, subgrupos desiguales).',
  'Менее опытные чаще сообщали о переломах, опытные — о мягкотканных травмах; авторы поддерживают оптимизацию техники, нейромышечный контроль и постепенное управление нагрузкой (поперечное, самоотчёт).':
    'Los menos experimentados notificaron más fracturas, los experimentados lesiones de tejidos blandos; los autores apoyan la optimización de la técnica, el control neuromuscular y la gestión gradual de la carga (transversal, autoinforme).',
  'PMID 42741895 — Melkonyan 2026, Injury patterns and technique-specific determinants in competitive arm wrestling (J Sports Med Phys Fitness 2026; онлайн-опрос, n=46, самоотчёт, exploratory)':
    'PMID 42741895 — Melkonyan 2026, Injury patterns and technique-specific determinants in competitive arm wrestling (J Sports Med Phys Fitness 2026; encuesta en línea, n=46, autoinforme, exploratorio)',
  'Перелом плеча: видео-анализ оси и корпуса': 'Fractura de húmero: análisis de vídeo del eje y el torso',
  'Ретроспективный видео-анализ 74 переломов диафиза плеча при армрестлинге против 74 соперников без травмы (n=148; оценка двух ортопедов; PMID 42204597, BMC Sports Sci Med Rehabil 2026): 62.2% (46/74) переломов — в защитной зоне, 37.8% (28/74) — в атакующей.':
    'Análisis retrospectivo de vídeo de 74 fracturas del diafisario humeral en armwrestling frente a 74 rivales sin lesión (n=148; evaluado por dos ortopedas; PMID 42204597, BMC Sports Sci Med Rehabil 2026): 62.2% (46/74) de las fracturas fueron en zona defensiva, 37.8% (28/74) en zona ofensiva.',
  'Перелом был связан с поворотом корпуса в сторону атаки (p<0.001); у 81.1% случаев — нарушение оси кисть–локоть–плечо и заднее положение кисти относительно плеча (p<0.001); угловая зона травмы p=0.032.':
    'La fractura se asoció con la rotación del torso hacia el lado de ataque (p<0.001); en el 81.1% de los casos hubo alteración del eje muñeca–codo–hombro y mano situada por detrás del hombro (p<0.001); zona angular de la lesión p=0.032.',
  'Видео-анализ 74 переломов — наблюдательное исследование (не РКИ, причинность не доказана); практика: держи кисть–локоть–плечо в одной оси, не разворачивай корпус в сторону атаки и помни, что переломы чаще в защитной позиции.':
    'El análisis de vídeo de 74 fracturas es un estudio observacional (no es un ECA, causalidad no demostrada); práctica: mantén muñeca–codo–hombro en un mismo eje, no gires el torso hacia el lado de ataque y recuerda que las fracturas son más frecuentes en posición defensiva.',
  'PMID 42204597 — Öğümsöğütlü 2026, Trunk rotation and hand-elbow-shoulder axis disruption increase the risk of humeral shaft fractures during arm wrestling: a video analysis study (BMC Sports Sci Med Rehabil 2026; ретроспективный видео-анализ, 74 перелома vs 74 контроля)':
    'PMID 42204597 — Öğümsöğütlü 2026, Trunk rotation and hand-elbow-shoulder axis disruption increase the risk of humeral shaft fractures during arm wrestling: a video analysis study (BMC Sports Sci Med Rehabil 2026; análisis retrospectivo de vídeo, 74 fracturas vs 74 controles)',
  'Подростки: carrying angle и ИМТ (case-control)': 'Adolescentes: carrying angle e IMC (caso-control)',
  'Многоцентровое case-control (6 больниц, 2010–2024; PMID 43114372, J Orthop Surg Res 2026): 19 подростков с переломом медиального надмыщелка при армрестлинге против 19 сверстников (по возрасту/полу) с supracondylar-переломом плеча.':
    'Caso-control multicéntrico (6 hospitales, 2010–2024; PMID 43114372, J Orthop Surg Res 2026): 19 adolescentes con fractura del epicóndilo medial en armwrestling frente a 19 pares (emparejados por edad/sexo) con fractura supracondílea de húmero.',
  'У случаев больше carrying angle (18.78° ± 2.91° против 14.28° ± 2.55°; Cohen d=1.64) и выше ИМТ (21.01 ± 2.33 против 17.10 ± 2.42 кг/м²); скорректированные OR: carrying angle 1.593 (95% CI 1.060–2.393), ИМТ 1.858 (95% CI 1.081–3.196); возраст, рост и скелетная зрелость не различались.':
    'Los casos tenían mayor carrying angle (18.78° ± 2.91° frente a 14.28° ± 2.55°; Cohen d=1.64) y mayor IMC (21.01 ± 2.33 frente a 17.10 ± 2.42 kg/m²); OR ajustadas: carrying angle 1.593 (IC 95% 1.060–2.393), IMC 1.858 (IC 95% 1.081–3.196); edad, talla y madurez esquelética no difirieron.',
  'Case-control 19 случаев (всего n=38, наблюдательное исследование — не причинность и не порог скрининга): у подростков с большим carrying angle/ИМТ — щадящий старт, без отказов и максимумов в проигрышной позиции; при боли — медицинская оценка.':
    'Caso-control de 19 casos (total n=38, estudio observacional — no causalidad ni umbral de cribado): en adolescentes con mayor carrying angle/IMC — inicio suave, sin fallos ni máximos en posición perdedora; con dolor — evaluación médica.',
  'PMID 43114372 — Park 2026, carrying angle и BMI при переломах медиального надмыщелка у подростков (J Orthop Surg Res 2026; case-control 19 vs 19, наблюдательное)':
    'PMID 43114372 — Park 2026, carrying angle and BMI in medial epicondyle fractures in adolescents (J Orthop Surg Res 2026; caso-control 19 vs 19, observacional)',
  'Готовность: green / yellow / red': 'Preparación: green / yellow / red',
  'Готовность — по assessArmReadiness (arm-readiness.engine.ts): green → proceed, yellow → modify (удержать/снизить), red → hold (остановить нагрузку и проверить симптомы).':
    'Preparación — mediante assessArmReadiness (arm-readiness.engine.ts): green → proceed, yellow → modify (mantener/reducir), red → hold (detener la carga y comprobar síntomas).',
  'Если сигналов нет, readiness = unknown: решение не считается «зелёным» (arm-readiness.engine.ts).':
    'Sin señales, preparación = unknown: la decisión no se considera «verde» (arm-readiness.engine.ts).',
  'практика ARM-методики (arm-readiness.engine.ts)': 'práctica de la metodología ARM (arm-readiness.engine.ts)',
  'Сон и HRV': 'Sueño y HRV',
  'Сон и HRV — входы готовности; при плохом сне или низком HRV сначала восстановление, потом прогрессия (arm-readiness.engine.ts).':
    'Sueño y HRV son entradas de preparación; con mal sueño o HRV bajo, primero recuperación y después progresión (arm-readiness.engine.ts).',
  'Пороги сна/HRV/стресса уже заданы в ARM_READINESS_THRESHOLDS (arm-readiness.engine.ts) — не подменяй их новыми числами.':
    'Los umbrales de sueño/HRV/estrés ya están definidos en ARM_READINESS_THRESHOLDS (arm-readiness.engine.ts) — no los sustituyas por números nuevos.',
  'практика ARM-методики (arm-readiness.engine.ts: ARM_READINESS_THRESHOLDS)':
    'práctica de la metodología ARM (arm-readiness.engine.ts: ARM_READINESS_THRESHOLDS)',
  'ACWR и боль': 'ACWR y dolor',
  'Высокий ACWR — сигнал разгрузить стол и объём (arm-acwr.engine.ts, arm-adaptive-taper.engine.ts); пороги — armAcwrZoneFor.':
    'ACWR alto es una señal para descargar la mesa y el volumen (arm-acwr.engine.ts, arm-adaptive-taper.engine.ts); umbrales — armAcwrZoneFor.',
  'Боль отслеживай 24/48 ч: до / во время / на следующее утро (arm-pain-monitor.engine.ts); при вердикте stop — стоп-нагрузка, к врачу.':
    'Controla el dolor 24/48 h: antes / durante / a la mañana siguiente (arm-pain-monitor.engine.ts); si el veredicto es stop — detén la carga, acude al médico.',
  'практика ARM-методики (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-pain-monitor.engine.ts)':
    'práctica de la metodología ARM (arm-acwr.engine.ts, arm-readiness.engine.ts, arm-pain-monitor.engine.ts)',
  'Возврат к нагрузке после паузы': 'Retorno a la carga tras una pausa',
  'После паузы/травмы — фазы resolveArmReturnToLoad (arm-return-to-load.engine.ts): hold → isometric → low_load → build → return → load.':
    'Tras pausa/lesión — fases de resolveArmReturnToLoad (arm-return-to-load.engine.ts): hold → isometric → low_load → build → return → load.',
  'Без подтверждения врача — только контролируемый возврат (clinicianCleared=false ограничивает фазу); это не назначенный срок.':
    'Sin autorización médica — solo retorno controlado (clinicianCleared=false limita la fase); no es un plazo prescrito.',
  'практика ARM-методики (arm-return-to-load.engine.ts)':
    'práctica de la metodología ARM (arm-return-to-load.engine.ts)',
  'Взвешивание: окно 24–30 ч': 'Pesaje: ventana de 24–30 h',
  'Взвешивание — в окне 24–30 часов до старта: не раньше чем за 30 и не позже чем за 24 часа (WAF 2026, разд. 1.4.2).':
    'Pesaje — en la ventana de 24–30 horas antes del inicio: no antes de 30 ni después de 24 horas (WAF 2026, sec. 1.4.2).',
  'Окно и место взвешивания уточняй у организаторов турнира: регламент события может уточнять правила WAF.':
    'Confirma la ventana y el lugar del pesaje con los organizadores del torneo: el reglamento del evento puede precisar las reglas WAF.',
  'WAF 2026 Rules, разд. 1.4.2 (взвешивание); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.2 (pesaje); verificar con los organizadores',
  'Весовая: строго в ноль': 'Categoría de peso: estrictamente a cero',
  'WAF 2026 (разд. 1.4): без скидки на одежду; вес должен регистрироваться в ноль (например, 70 кг → 70.0 кг) — границу весовой нельзя превышать.':
    'WAF 2026 (sec. 1.4): sin descuento por ropa; el peso debe registrarse a cero (p. ej., 70 kg → 70.0 kg) — no se puede superar el límite de la categoría.',
  'Если не укладываешься в категорию — по WAF 2026 (1.4.6) можно перейти на одну весовую выше; решай до взвешивания и сверь с организаторами.':
    'Si no entras en la categoría — según WAF 2026 (1.4.6) puedes subir una categoría de peso; decide antes del pesaje y confírmalo con los organizadores.',
  'WAF 2026 Rules, разд. 1.4 (взвешивание в ноль, без скидки на одежду; 1.4.6 — одна весовая выше); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4 (pesaje a cero, sin descuento por ropa; 1.4.6 — una categoría arriba); verificar con los organizadores',
  'Честная пометка: контент — практика/обзор; не медицинская рекомендация.':
    'Nota honesta: el contenido es práctica/revisión; no es una recomendación médica.',
  'Дисциплина armlifting → приоритет имплементам и хвату (arm-rulebook.ts).':
    'Disciplina armlifting → prioridad a implementos y agarre (arm-rulebook.ts).',
  'Дисциплина hybrid → включены имплементы армлифтинга и стол армрестлинга.':
    'Disciplina hybrid → se incluyen implementos de armlifting y la mesa de armwrestling.',
  'Дисциплина armwrestling → общий набор ARM-подсказок.':
    'Disciplina armwrestling → el conjunto general de consejos ARM.',
  'Уровень beginner → сначала безопасность новичка: разминка/стол и старт.':
    'Nivel beginner → primero la seguridad del principiante: calentamiento/mesa e inicio.',
  'Уровень {0} → общий порядок подсказок.': 'Nivel {0} → orden general de consejos.',
  'Недель в плане: {0} — делод-недели смотри по фазам ARM (arm-builder.engine.ts).':
    'Semanas en el plan: {0} — consulta las semanas de descarga según las fases ARM (arm-builder.engine.ts).',
  'Готовность {0} (arm-readiness: {1}) → сначала восстановление и делод.':
    'Preparación {0} (arm-readiness: {1}) → primero recuperación y descarga.',
  'Готовность {0} (arm-readiness) → без приоритета восстановления/делода.':
    'Preparación {0} (arm-readiness) → sin prioridad de recuperación/descarga.',
  'ACWR {0} — зона {1} (armAcwrZoneFor) → сначала разгрузка стола (table-acwr-deload).':
    'ACWR {0} — zona {1} (armAcwrZoneFor) → primero descargar la mesa (table-acwr-deload).',
  'ACWR {0} — зона {1} (armAcwrZoneFor) → без приоритета разгрузки стола.':
    'ACWR {0} — zona {1} (armAcwrZoneFor) → sin prioridad de descarga de mesa.',
  'ACWR {0} не удалось оценить{1} → без приоритета разгрузки стола.':
    'No se pudo evaluar ACWR {0}{1} → sin prioridad de descarga de mesa.',
  'Фокус {0} → сначала подсказки: {1}.': 'Foco {0} → primero consejos: {1}.',
  'Фокус {0} не распознан → общий порядок подсказок.': 'Foco {0} no reconocido → orden general de consejos.',
  'Вход не задан или некорректен — общий набор подсказок.':
    'Entrada no definida o incorrecta — conjunto general de consejos.',
  'Распознаваемых полей входа нет — общий набор подсказок.':
    'No hay campos de entrada reconocibles — conjunto general de consejos.',
  'к мизинцу': 'hacia el meñique',
  'к середине': 'hacia el medio',
  'к большому': 'hacia el pulgar',
  норма: 'normal',
  внимание: 'atención',
  критично: 'crítico',
  новичок: 'principiante',
  средний: 'intermedio',
  продвинутый: 'avanzado',
  соревновательный: 'competitivo',
  элита: 'élite',
  умеренная: 'moderada',
  тяжёлая: 'pesada',
  стресс: 'estrés',
  точно: 'exacto',
  продлить: 'ampliar',
  ужать: 'reducir',
  пропустить: 'omitir',
  классический: 'clásico',
  'стол-делод': 'mesa-descarga',
  'CoC-делод': 'CoC-descarga',
  'топролл-тейпер': 'toproll-taper',
  нет: 'ninguno',
  ок: 'ok',
  'есть предупреждения': 'hay advertencias',
  заблокирован: 'bloqueado',
  невалиден: 'no válido',
  СТОП: 'ALTO',
  ВНИМАНИЕ: 'ATENCIÓN',
  ИНФО: 'INFORMACIÓN',
  'оценка плана': 'evaluación del plan',
  'обратная связь по сетам': 'retroalimentación de series',
  готовность: 'preparación',
  'болевой монитор': 'monitor de dolor',
  рекомендации: 'recomendaciones',
  левая: 'izquierda',
  правая: 'derecha',
  'Экспорт арм-плана заблокирован: {0}': 'Exportación del plan de brazo bloqueada: {0}',
  'WAF {0} · кат. {1} кг · зачётов {2} — {3}{4}': 'WAF {0} · cat. {1} kg · competiciones {2} — {3}{4}',
  'L/R: асимметрия {0}% (слабая {1} {2}/{3})': 'L/R: asimetría {0}% (débil {1} {2}/{3})',
  'Сгонка: {0}': 'Pérdida de peso: {0}',
  'Цикл: {0} ({1} нед, подгонка {2}, тейпер {3})': 'Ciclo: {0} ({1} sem, ajuste {2}, taper {3})',
  'Медли: {0} — лучшие {1} = {2}': 'Medley: {0} — mejor {1} = {2}',
  'CoC: рабочая {0}{1}': 'CoC: de trabajo {0}{1}',
  'Режим: {0}': 'Modo: {0}',
  'Суперматч: {0} раундов, TUT {1}с': 'Supermatch: {0} rondas, TUT {1}s',
  'Спарринг {0}%: {1}': 'Sparring {0}%: {1}',
  'Помост {0}: {1} ({2}{3})': 'Plataforma {0}: {1} ({2}{3})',
  'Авторегуляция: объём ×{0}, RIR+{1}': 'Autorregulación: volumen ×{0}, RIR+{1}',
  '<div class="pro"><h3>📋 PRO-сводка тренера</h3><div class="pro-rows">{0}</div></div>':
    '<div class="pro"><h3>📋 Resumen PRO del entrenador</h3><div class="pro-rows">{0}</div></div>',
  накопление: 'acumulación',
  интенсификация: 'intensificación',
  делод: 'descarga',
  пик: 'pico',
  '<div class="gantt"><div style="display:flex;gap:3px">{0}</div><div class="legend"><span><i style="background:#22c55e"></i>накопление</span><span><i style="background:#f59e0b"></i>интенсификация</span><span><i style="background:#ef4444"></i>пик</span><span><i style="background:#60a5fa"></i>делод</span></div></div>':
    '<div class="gantt"><div style="display:flex;gap:3px">{0}</div><div class="legend"><span><i style="background:#22c55e"></i>acumulación</span><span><i style="background:#f59e0b"></i>intensificación</span><span><i style="background:#ef4444"></i>pico</span><span><i style="background:#60a5fa"></i>descarga</span></div></div>',
  '· свой вес': '· peso corporal',
  '· резина': '· goma',
  '· изометрия': '· isometría',
  '· инструмент': '· implemento',
  '· внешняя нагрузка': '· carga externa',
  '≈{0} кг{1}': '≈{0} kg{1}',
  '· вес не задан': '· peso no definido',
  'РУ {0}° {1}': 'WA {0}° {1}',
  'холд {0}с': 'sostén {0}s',
  '<div class="ex-why"><b>Что/зачем:</b> {0} — {1}</div><div class="ex-c">⚠ Ошибка: {2}</div>{3}{4}{5}{6}':
    '<div class="ex-why"><b>Qué/por qué:</b> {0} — {1}</div><div class="ex-c">⚠ Error: {2}</div>{3}{4}{5}{6}',
  '<section class="sess"><h4>День {0} — {1} <span class="chip">{2}</span> {3} <span class="wtot">{4} сетов</span></h4>{5}<table class="t"><thead><tr><th>Упражнение</th><th>Мышца</th><th>Сеты×Повт</th><th>РУ</th><th>Темп</th></tr></thead><tbody>{6}</tbody></table></section>':
    '<section class="sess"><h4>Día {0} — {1} <span class="chip">{2}</span> {3} <span class="wtot">{4} series</span></h4>{5}<table class="t"><thead><tr><th>Ejercicio</th><th>Músculo</th><th>Series×Reps</th><th>WA</th><th>Tempo</th></tr></thead><tbody>{6}</tbody></table></section>',
  '· 🏁 старт {0}{1} (тейпер-окно)': '· 🏁 inicio {0}{1} (ventana de taper)',
  '(делод)': '(descarga)',
  '(тейпер)': '(taper)',
  '<section class="week"><h3><span class="ph" style="background:{0}">{1}</span> Неделя {2}{3}{4}{5} <span class="wtot">{6} сетов · {7} сесс.</span></h3>{8}{9}</section>':
    '<section class="week"><h3><span class="ph" style="background:{0}">{1}</span> Semana {2}{3}{4}{5} <span class="wtot">{6} series · {7} ses.</span></h3>{8}{9}</section>',
  '{0} · {1} нед · {2}': '{0} · {1} sem · {2}',
  '<div><b>Баланс:</b> {0}</div>': '<div><b>Equilibrio:</b> {0}</div>',
  'Фаза: {0}': 'Fase: {0}',
  'Старт: {0}': 'Competición: {0}',
  'Векторы: {0}': 'Vectores: {0}',
  'Сила стола: {0}': 'Fuerza de mesa: {0}',
  'Фолы: {0}': 'Faltas: {0}',
  '<div class="rows"><b>🥋 Движение схватки:</b> {0}</div>':
    '<div class="rows"><b>🥋 Movimiento del combate:</b> {0}</div>',
  '<div class="rows"><b>🏋️ Движение армлифтинга:</b> {0}</div>':
    '<div class="rows"><b>🏋️ Movimiento de armlifting:</b> {0}</div>',
  '<div class="card"><h3>🔬 Диагностика — сустав/сухожилие (механизм)</h3><div class="rows">{0}{1}{2}{3}{4}<div>Асимметрия {5}% · Bench {6}</div><div>{7} {8}</div></div><div class="meta">WR Rolling Thunder {9} · весовые WAF · каталог ARM · потолок сухожилий 1.2× против мышц 1.7×</div>{10}</div>':
    '<div class="card"><h3>🔬 Diagnóstico — articulación/tendón (mecanismo)</h3><div class="rows">{0}{1}{2}{3}{4}<div>Asimetría {5}% · Bench {6}</div><div>{7} {8}</div></div><div class="meta">WR Rolling Thunder {9} · categorías WAF · catálogo ARM · techo de tendones 1.2× frente a músculos 1.7×</div>{10}</div>',
  '<span>🎯 12 точек: {0}/12 ({1}%)</span>': '<span>🎯 12 puntos: {0}/12 ({1}%)</span>',
  '<header class="head"><div style="display:flex;align-items:flex-start;gap:16px"><div style="flex:1"><h1>🤝 Арм-план — {0}</h1><div class="chips"><span>{1} нед</span><span>{2}</span><span>{3}</span><span>{4}</span>{5}<span>{6}</span></div><div class="rat">{7}</div></div><div class="qr"><div>План</div><div>{8}</div></div></div></header>':
    '<header class="head"><div style="display:flex;align-items:flex-start;gap:16px"><div style="flex:1"><h1>🤝 Plan de brazo — {0}</h1><div class="chips"><span>{1} sem</span><span>{2}</span><span>{3}</span><span>{4}</span>{5}<span>{6}</span></div><div class="rat">{7}</div></div><div class="qr"><div>Plan</div><div>{8}</div></div></div></header>',
  '<div class="card method"><h3>📚 Методика</h3><div class="rows">{0}</div></div>':
    '<div class="card method"><h3>📚 Metodología</h3><div class="rows">{0}</div></div>',
  '<div class="card method"><h3>🧠 Почему такой план</h3><div class="rows">{0}{1}</div><div class="meta">Объяснения — тренировочный контекст (практика/эвристика/источники), не медицинская рекомендация.</div></div>':
    '<div class="card method"><h3>🧠 Por qué este plan</h3><div class="rows">{0}{1}</div><div class="meta">Las explicaciones son contexto de entrenamiento (práctica/heurística/fuentes), no una recomendación médica.</div></div>',
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Арм-план {0}</title><style>{1}</style></head><body>{2}{3}{4}{5}{6}{7}{8}<p class="foot">Профессиональный блок: РУ/РА/РН, потолок сухожилий 1.2× против мышц 1.7×, защита плечевой кости: боковая ≤3/упр первые 4 нед, >6/нед предупреждение, >9/нед блок, стол ≥50% — Кузнецов VIII, WR Rolling Thunder {9}, каталог ARM. Печать: откройте диалог печати и выберите «Сохранить как PDF».</p><script>window.onload=()=>window.print()</script></body></html>':
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Plan de brazo {0}</title><style>{1}</style></head><body>{2}{3}{4}{5}{6}{7}{8}<p class="foot">Bloque profesional: WA/RA/WD, techo de tendones 1.2× frente a músculos 1.7×, protección del húmero: lateral ≤3/ejer primeras 4 sem, >6/sem advertencia, >9/sem bloqueo, mesa ≥50% — Kuznetsov VIII, WR Rolling Thunder {9}, catálogo ARM. Impresión: abre el diálogo de impresión y elige «Guardar como PDF».</p><script>window.onload=()=>window.print()</script></body></html>',
  '· 🏁 старт {0}': '· 🏁 inicio {0}',
  'Арм Н{0} {1} {2}{3}{4}': 'Brazo S{0} {1} {2}{3}{4}',
  'Заметка сессии: {0}': 'Nota de sesión: {0}',
  'Неделя: {0}': 'Semana: {0}',
  'Н{0} · сессия {1} ·': 'S{0} · sesión {1} ·',
  'Заметка: {0}': 'Nota: {0}',
  Неделя: 'Semana',
  Блок: 'Bloque',
  Фаза: 'Fase',
  Старт: 'Competición',
  Делод: 'Descarga',
  День: 'Día',
  Сессия: 'Sesión',
  Характер: 'Carácter',
  Стол: 'Mesa',
  Упражнение: 'Ejercicio',
  Мышца: 'Músculo',
  Сеты: 'Series',
  ПовтMin: 'RepMin',
  ПовтMax: 'RepMax',
  ВесМин: 'PesoMin',
  ВесМакс: 'PesoMax',
  ОтдыхС: 'DescansoS',
  Темп: 'Tempo',
  ХолдС: 'SosténS',
  Разминка: 'Calentamiento',
  Комментарий: 'Comentario',
  да: 'sí',
  'Отчёт сформирован ARM-планировщиком (локально). Оценки SFR/Tier и качества — практика/эвристика репозитория, не медицинская норма; при боли/травме — к врачу. WAF-правила — сверяйте с организаторами.':
    'Informe generado por el planificador ARM (local). Las evaluaciones SFR/Tier y de calidad son práctica/heurística del repositorio, no una norma médica; con dolor/lesión — acude al médico. Verifica las reglas WAF con los organizadores.',
  'на курсе': 'en ciclo',
  отлично: 'excelente',
  хорошо: 'bien',
  удовлетворительно: 'aceptable',
  слабо: 'débil',
  Тест: 'Prueba',
  '# ARM-план: {0}': '# Plan ARM: {0}',
  'План не передан/не собран — нет недель для отчёта.':
    'Plan no transferido/no construido — no hay semanas para el informe.',
  '**Дисциплина:** {0}': '**Disciplina:** {0}',
  '**Уровень:** {0}': '**Nivel:** {0}',
  '**Недель:** {0}': '**Semanas:** {0}',
  '**Атлет:** {0}': '**Atleta:** {0}',
  '**Дата:** {0}': '**Fecha:** {0}',
  '## Сводка': '## Resumen',
  '- Паттерн: {0}': '- Patrón: {0}',
  '- Недель: {0} · сессий всего: {1} · сессий/нед: {2} (первая неделя: {3})':
    '- Semanas: {0} · sesiones totales: {1} · sesiones/sem: {2} (primera semana: {3})',
  '- Упражнений: {0} · сетов всего: {1}': '- Ejercicios: {0} · series totales: {1}',
  '- Рационал:': '- Justificación:',
  '- … ещё {0} строк': '- … {0} líneas más',
  '- Рационал: — (нет данных)': '- Justificación: — (sin datos)',
  '## Качество и безопасность': '## Calidad y seguridad',
  '- Оценка: **{0}/100** — {1}': '- Evaluación: **{0}/100** — {1}',
  '- Показаны {0} из {1} слабейших подшкал.': '- Se muestran {0} de {1} subescalas más débiles.',
  '**Недели (сеты/флаги):**': '**Semanas (series/indicadores):**',
  '- Н{0} · {1} сетов · {2}': '- S{0} · {1} series · {2}',
  '_Оценка — эвристика репозитория, не медицинская норма._':
    '_La evaluación es una heurística del repositorio, no una norma médica._',
  '- Оценка: нет данных (scoreArmPlan недоступен).': '- Evaluación: sin datos (scoreArmPlan no disponible).',
  '**Валидация:**': '**Validación:**',
  '- Нет данных валидации.': '- Sin datos de validación.',
  '- Статус: {0} · ошибки: {1} · блокировки: {2} · предупреждения: {3}':
    '- Estado: {0} · errores: {1} · bloqueos: {2} · advertencias: {3}',
  '- ошибка: {0}': '- error: {0}',
  '- … ещё {0} ошибок': '- … {0} errores más',
  '- блокировка: {0}': '- bloqueo: {0}',
  '- … ещё {0} блокировок': '- … {0} bloqueos más',
  '- предупреждение: {0}': '- advertencia: {0}',
  '- … ещё {0} предупреждений': '- … {0} advertencias más',
  '**Экспорт заблокирован:**': '**Exportación bloqueada:**',
  '- … ещё {0}': '- … {0} más',
  '## Аудит покрытия': '## Auditoría de cobertura',
  'Нет данных аудита — план не передан или аудит недоступен.':
    'Sin datos de auditoría — plan no transferido o auditoría no disponible.',
  '- Покрытие: {0}/{1} ({2}%)': '- Cobertura: {0}/{1} ({2}%)',
  '- Не покрыты: {0}': '- Sin cobertura: {0}',
  '- Дубли в неделе 1: {0}': '- Duplicados en la semana 1: {0}',
  '## Недели': '## Semanas',
  тейпер: 'taper',
  'старт {0}{1}': 'inicio {0}{1}',
  'блок: {0}': 'bloque: {0}',
  'стол: {0}': 'mesa: {0}',
  '### Неделя {0}{1}': '### Semana {0}{1}',
  '_Заметка: {0}_': '_Nota: {0}_',
  '- нет сессий': '- sin sesiones',
  'День {0}': 'Día {0}',
  '- {0}: — (упражнений нет)': '- {0}: — (sin ejercicios)',
  '· ~{0} кг': '· ~{0} kg',
  '· Класс {0} · SFR {1}/5': '· Clase {0} · SFR {1}/5',
  '## Что делать дальше': '## Qué hacer después',
  '- … ещё {0} рекомендаций (движок рекомендаций ARM).': '- … {0} recomendaciones más (motor de recomendaciones ARM).',
  'Нет данных рекомендаций — движок рекомендаций ARM не вернул пунктов.':
    'Sin datos de recomendaciones — el motor de recomendaciones ARM no devolvió elementos.',
  '## Объяснения и источники': '## Explicaciones y fuentes',
  'Источники: {0}': 'Fuentes: {0}',
  '### Почему упражнения здесь': '### Por qué estos ejercicios están aquí',
  '> Объяснения — тренировочный контекст (практика/эвристика/источники), не медицинская рекомендация.':
    '> Las explicaciones son contexto de entrenamiento (práctica/heurística/fuentes), no una recomendación médica.',
  'Арм 2×/нед — Стол + Поддержка': 'Brazo 2×/sem — Mesa + Soporte',
  тренировка: 'entrenamiento',
  тяж: 'pesado',
  отдых: 'descanso',
  памп: 'bombeo',
  'Новичок: стол тяж 1× + поддержка 1×. Tendon-адаптация, 3 мес без 100% спарринга.':
    'Principiante: mesa pesada 1× + soporte 1×. Adaptación de tendones, 3 meses sin sparring al 100%.',
  'Арм 3×/нед — Фулл-арм': 'Brazo 3×/sem — Brazo completo',
  'Стол + хват + поддержка. 48ч между тяжёлыми.': 'Mesa + agarre + soporte. 48 h entre sesiones pesadas.',
  'Арм 4×/нед — Стол/Хват/Техника/Поддержка': 'Brazo 4×/sem — Mesa/Agarre/Técnica/Soporte',
  'Классика StrengthLog: 2 стола (тяж+техника) + хват + поддержка. 1–2 дня отдых.':
    'Clásico de StrengthLog: 2 mesas (pesada+técnica) + agarre + soporte. 1–2 días de descanso.',
  'Арм 5×/нед — PRO специализация': 'Brazo 5×/sem — Especialización PRO',
  'PRO: стол тяж + молот + хват тяж + стол техника + поддержка. Для advanced с хорошей рекавери.':
    'PRO: mesa pesada + martillo + agarre pesado + mesa técnica + soporte. Para advanced con buena recuperación.',
  'Rolling 3/1 (4 дня)': 'Rolling 3/1 (4 días)',
  '3/1 rolling: стол/хват/поддержка/отдых. Не привязан к неделе, как bb rolling.':
    '3/1 rolling: mesa/agarre/soporte/descanso. No ligado a la semana, como bb rolling.',
  'Хват 3× — Поддержка/Щипок/Дробление': 'Agarre 3× — Soporte/Pinza/Aplastamiento',
  'Армлифтинг: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + дробление (CoC).':
    'Armlifting: soporte (Rolling Thunder/Axle) + pinza (Saxon/Hub) + aplastamiento (CoC).',
  'Хват 4× — Микс': 'Agarre 4× — Mixto',
  'Армлифтинг 4×: поддержка 2× + щипок + дробление. Для соревнований.':
    'Armlifting 4×: soporte 2× + pinza + aplastamiento. Para competición.',
  'Гибрид 4× — Арм + Поддержка + Ноги': 'Híbrido 4× — Brazo + Soporte + Piernas',
  'Гибрид: стол + хват + поддержка + ноги/кор (якорь).': 'Híbrido: mesa + agarre + soporte + piernas/core (ancla).',
  'Арм 6×/нед — PRO стол + хват': 'Brazo 6×/sem — Mesa PRO + agarre',
  'PRO 6×/нед: 2 стола тяж (TableHeavy/TablePronation) + техника стола (TableTech) + 2 хвата (GripHeavy/SupportGrip) + поддержка. Только advanced/enhanced с хорошей рекавери — практика, не медицинская норма.':
    'PRO 6×/sem: 2 mesas pesadas (TableHeavy/TablePronation) + técnica de mesa (TableTech) + 2 agarres (GripHeavy/SupportGrip) + soporte. Solo advanced/enhanced con buena recuperación — práctica, no una norma médica.',
  'Арм 2×/нед — Поддержание': 'Brazo 2×/sem — Mantenimiento',
  'Поддержание 2×/нед: 1 стол тяж + 1 поддержка при нехватке времени. Объём ниже развивающего — практика поддержания, не медицинская норма.':
    'Mantenimiento 2×/sem: 1 mesa pesada + 1 soporte cuando falta tiempo. Volumen por debajo del de desarrollo — práctica de mantenimiento, no una norma médica.',
  'Арм 1×/нед — Дорожный/высокая загрузка': 'Brazo 1×/sem — Viaje/carga alta',
  '1×/нед: фулл-арм на командировку или высокую загрузку по жизни. Поддержание, не развитие; при возможности вернитесь к 2–3 дням.':
    '1×/sem: brazo completo para un viaje de trabajo o carga alta de vida. Mantenimiento, no desarrollo; cuando puedas, vuelve a 2–3 días.',
  'Арм 3×/нед — Дом/минимум оборудования': 'Brazo 3×/sem — Casa/equipo mínimo',
  '3×/нед дома с минимумом оборудования (резинки/эспандер): база армрестлинга + поддержка + молот. Стол не требуется — практика, не медицинская норма.':
    '3×/sem en casa con equipo mínimo (gomas/expansor): base de armwrestling + soporte + martillo. No hace falta mesa — práctica, no una norma médica.',
  'Арм 4×/нед — Женский базовый (стол/хват/поддержка/техника)':
    'Brazo 4×/sem — Base femenina (mesa/agarre/soporte/técnica)',
  'Женский базовый 4×/нед: стол тяж + хват + поддержка + стол-техника. Объём и интенсивность — индивидуально по восстановлению; практика, не медицинская рекомендация.':
    'Base femenina 4×/sem: mesa pesada + agarre + soporte + mesa técnica. Volumen e intensidad — individuales según recuperación; práctica, no una recomendación médica.',
  'Арм 3×/нед — 40+ (2 тяжёлых максимум)': 'Brazo 3×/sem — 40+ (máximo 2 pesadas)',
  '40+: не больше 2 тяжёлых сессий (стол + хват) и поддержка, больше дней восстановления. Не медицинская рекомендация — при ограничениях согласуйте нагрузку с врачом.':
    '40+: no más de 2 sesiones pesadas (mesa + agarre) y soporte, más días de recuperación. No es una recomendación médica — con limitaciones, acuerda la carga con tu médico.',
  'Арм 4×/нед — Press-акцент (боковое/жим)': 'Brazo 4×/sem — Enfoque press (lateral/press)',
  'Press-акцент 4×/нед: боковое давление/жим (SidePress + Support) + стол тяж + база армрестлинга. Трицепс работает в press-связке, отдельной мышцы в модели нет — практика, не медицинская норма.':
    'Enfoque press 4×/sem: presión lateral/press (SidePress + Support) + mesa pesada + base de armwrestling. El tríceps trabaja en la cadena de press, no hay músculo separado en el modelo — práctica, no una norma médica.',
  'Арм 4×/нед — Toproll/rising/пронация': 'Brazo 4×/sem — Toproll/rising/pronación',
  'Toproll-акцент 4×/нед: пронация/стол (TablePronation), хват (GripHeavy), база с rising (ArmWrestlingBase) и поддержка. Под выбранную технику toproll; практика, не медицинская норма.':
    'Enfoque toproll 4×/sem: pronación/mesa (TablePronation), agarre (GripHeavy), base con rising (ArmWrestlingBase) y soporte. Para la técnica toproll elegida; práctica, no una norma médica.',
  'Арм 4×/нед — Hook/cup/тяга на себя': 'Brazo 4×/sem — Hook/cup/tirón hacia ti',
  'Hook-акцент 4×/нед: cup/кисть (TableCup), тяга на себя (BackPress), супинация (TableSupination) и молот. Под выбранную технику hook; практика, не медицинская норма.':
    'Enfoque hook 4×/sem: cup/muñeca (TableCup), tirón hacia ti (BackPress), supinación (TableSupination) y martillo. Para la técnica hook elegida; práctica, no una norma médica.',
  'Арм 3×/нед — Армлифтинг': 'Brazo 3×/sem — Armlifting',
  'Армлифтинг 3×/нед: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + общая база хвата. Практика, не медицинская норма.':
    'Armlifting 3×/sem: soporte (Rolling Thunder/Axle) + pinza (Saxon/Hub) + base general de agarre. Práctica, no una norma médica.',
  'Арм 4×/нед — Армлифтинг + стол (гибрид)': 'Brazo 4×/sem — Armlifting + mesa (híbrido)',
  'Гибрид 4×/нед: армлифтинг (поддержка + щипок) + стол тяж + гибридная сессия (стол/хват/боковое). Совмещение армлифтинга и армрестлинга; практика, не медицинская норма.':
    'Híbrido 4×/sem: armlifting (soporte + pinza) + mesa pesada + sesión híbrida (mesa/agarre/lateral). Combinación de armlifting y armwrestling; práctica, no una norma médica.',
  'Арм 3×/нед — Пик/контест-цикл': 'Brazo 3×/sem — Ciclo de pico/competición',
  'Пик/контест-цикл 3×/нед: стол тяж + техника стола + лёгкая поддержка, меньше объёма. Для advanced/enhanced в подводке; практика, не медицинская гарантия результата.':
    'Ciclo de pico/competición 3×/sem: mesa pesada + técnica de mesa + soporte ligero, menos volumen. Para advanced/enhanced en la puesta a punto; práctica, no una garantía médica de resultados.',
  '[arm-split-patterns] Инвариант нарушен:': '[arm-split-patterns] Invariante violada:',
  'Методика проекта: специальная структура собрана из фаз ARM-планировщика и упражнений каталога; не медицинская норма и не клиническое исследование.':
    'Metodología del proyecto: la estructura especial se compone de fases del planificador ARM y ejercicios del catálogo; no es una norma médica ni un estudio clínico.',
  'Практика армрестлинга/армлифтинга: тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.':
    'Práctica de armwrestling/armlifting: esquemas de entrenamiento con ejercicios del catálogo ARM; no es una norma médica ni un estudio clínico.',
  'Стол — база (женский)': 'Mesa — base (femenino)',
  'Cup, супинация/пронация и тяга в умеренном объёме': 'Cup, supinación/pronación y tirón en volumen moderado',
  'Стол — техника (женский)': 'Mesa — técnica (femenino)',
  'Cup, ротации, rising, radial и containment': 'Cup, rotaciones, rising, radial y containment',
  'Поддержка (женский)': 'Soporte (femenino)',
  'Задняя цепь, плечо, бицепс, кор и большой палец': 'Cadena posterior, hombro, bíceps, core y pulgar',
  'Хват и предплечье (женский)': 'Agarre y antebrazo (femenino)',
  'Fat Gripz, блины и предплечье без максимумов': 'Fat Gripz, discos y antebrazo sin máximos',
  'Стол — 40+, умеренно': 'Mesa — 40+, moderado',
  'Cup, супинация/пронация и тяга без максимумов': 'Cup, supinación/pronación y tirón sin máximos',
  'Стол — техника 40+': 'Mesa — técnica 40+',
  'Технические повторы и containment без тяжёлых весов': 'Repeticiones técnicas y containment sin pesos pesados',
  'Поддержка 40+': 'Soporte 40+',
  'Задняя цепь, плечо, бицепс, кор и палец': 'Cadena posterior, hombro, bíceps, core y dedo',
  'Возврат — изометрия и контроль': 'Retorno — isometría y control',
  'Мягкие изометрические холды и плечо без внешней нагрузки': 'Sostenes isométricos suaves y hombro sin carga externa',
  'Возврат — резинки и лёгкие гантели': 'Retorno — gomas y mancuernas ligeras',
  'Cup, пронация/супинация и containment в щадящем режиме': 'Cup, pronación/supinación y containment en modo suave',
  'Возврат — восстановительная': 'Retorno — recuperación',
  'Разгибатели, ротаторы плеча, палец и back pressure': 'Extensores, rotadores del hombro, dedo y back pressure',
  'Дом — фулл-арм': 'Casa — brazo completo',
  'Cup, пронация/супинация, rising и молот с гантелями и резинками':
    'Cup, pronación/supinación, rising y martillo con mancuernas y gomas',
  'Дом — тяга и кисть': 'Casa — tirón y muñeca',
  'Back pressure резинкой, cup, молот, radial и палец': 'Back pressure con goma, cup, martillo, radial y dedo',
  'Дом — поддержка': 'Casa — soporte',
  'Тяга, бицепс, плечо, разгибатели и containment': 'Tirón, bíceps, hombro, extensores y containment',
  'Поездка — фулл-арм на резинках': 'Viaje — brazo completo con gomas',
  'Пронация, супинация, rising, containment и плечо': 'Pronación, supinación, rising, containment y hombro',
  'Поездка — поддержка и восстановление': 'Viaje — soporte y recuperación',
  'Разгибатели, ротаторы плеча, палец и back pressure резинкой':
    'Extensores, rotadores del hombro, dedo y back pressure con goma',
  'Женский базовый блок (4 нед)': 'Bloque base femenino (4 sem)',
  'Женский — база армрестлинга': 'Femenino — base de lucha de brazos',
  женский: 'femenino',
  сила: 'fuerza',
  армрестлинг: 'lucha de brazos',
  '4 недели': '4 semanas',
  'Мягкий вход: стол, техника и поддержка с акцентом на контроль и восстановление':
    'Entrada suave: mesa, técnica y soporte con énfasis en control y recuperación',
  'Женский силовой блок (8 нед)': 'Bloque de fuerza femenino (8 sem)',
  'Женский — сила и объём': 'Femenino — fuerza y volumen',
  '8 недель': '8 semanas',
  'Стол, техника, поддержка и хват: 4 дня без максимумов и с контролем RIR':
    'Mesa, técnica, soporte y agarre: 4 días sin máximos y con control de RIR',
  'Masters 40+: умеренный блок (6 нед)': 'Masters 40+: bloque moderado (6 sem)',
  '40+ — 2 тяжёлых максимум': '40+ — máximo 2 pesadas',
  поддержание: 'mantenimiento',
  '6 недель': '6 semanas',
  'Больше восстановления: 2–3 подхода, RIR 3, без максимальных усилий':
    'Más recuperación: 2–3 series, RIR 3, sin esfuerzos máximos',
  'Возврат к нагрузке: щадящий вход (6 нед)': 'Retorno a la carga: entrada suave (6 sem)',
  'Return-to-load — низкий объём': 'Return-to-load — volumen bajo',
  возврат: 'retorno',
  'Изометрия, резинки и лёгкие гантели: RIR 4, низкий объём, без максимальных усилий; при боли — стоп и к специалисту':
    'Isometría, gomas y mancuernas ligeras: RIR 4, volumen bajo, sin esfuerzos máximos; con dolor — detente y acude a un especialista',
  'Дом/минимум: только гантели и резинки (6 нед)': 'Casa/mínimo: solo mancuernas y gomas (6 sem)',
  'Домашний минимум': 'Mínimo en casa',
  дом: 'casa',
  минимум: 'mínimo',
  масса: 'masa',
  '6 недель дома: cup, ротации, тяга, молот и поддержка без зала и спецснарядов':
    '6 semanas en casa: cup, rotaciones, tirón, martillo y soporte sin gimnasio ni equipo especial',
  'Поездка/отель: резинки и поддержание формы (4 нед, 2 дн)': 'Viaje/hotel: gomas y mantenerse en forma (4 sem, 2 d)',
  'Travel — 2 дня в неделю': 'Viaje — 2 días por semana',
  поездка: 'viaje',
  отель: 'hotel',
  '2 дня': '2 días',
  'Только резинки: 2 сессии в неделю поддерживают векторы стола в командировке':
    'Solo gomas: 2 sesiones por semana mantienen los vectores de mesa en un viaje de trabajo',
  '(левая)': '(izquierda)',
  '(правая)': '(derecha)',
  'нет данных': 'sin datos',
  'предложено расширить': 'propuesto ampliar',
  'предложено сузить': 'propuesto reducir',
  'строго пропустить': 'omisión estricta',
  техника: 'técnica',
  стол: 'mesa',
  хват: 'agarre',
  низкий: 'bajo',
  осторожный: 'cautela',
  высокий: 'alto',
  'скорость нарастания усилия': 'velocidad de desarrollo de fuerza',
  'скоростные синглы': 'singles de velocidad',
  синглы: 'singles',
  эспандеры: 'expansores',
  негативы: 'negativas',
  разминка: 'calentamiento',
  рабочий: 'de trabajo',
  испытание: 'prueba',
  'пинч/толстый гриф': 'pinza/barra gruesa',
  'делод/пик': 'descarga/pico',
  скорость: 'velocidad',
  пережим: 'cierre forzado',
  'удержание в слабом угле': 'sostén en el ángulo débil',
  макс: 'máx',
  'Симуляция старта (помоста):': 'Simulación de inicio (plataforma):',
  'Симуляция старта (стола):': 'Simulación de inicio (mesa):',
  'Симуляция старта пропущена:': 'Simulación de inicio omitida:',
  'Симуляция старта:': 'Simulación de inicio:',
  'Симуляция старта (': 'Simulación de inicio (',
  'симуляция помоста:': 'simulación de plataforma:',
  'симуляция стола:': 'simulación de mesa:',
  'Симуляция старта': 'Simulación de inicio',
  опенер: 'opener',
  'делоде/пике': 'descarga/pico',
  делоде: 'descarga',
  силовая: 'fuerza',
  техн: 'téc',
  'Сгонка: дата старта не задана — фаза не рассчитана.':
    'Pérdida de peso: fecha de competición no definida — fase no calculada.',
  'Сгонка: дата старта некорректна — фаза не рассчитана.':
    'Pérdida de peso: fecha de competición no válida — fase no calculada.',
  'Сгонка: дата старта уже прошла или сегодня — фаза и весогонка не рассчитаны.':
    'Pérdida de peso: la fecha de competición ya pasó o es hoy — fase y corte de peso no calculados.',
  'До старта {0} нед ({1}) · {2}': 'Hasta la competición {0} sem ({1}) · {2}',
  'WAF {0} · кат. {1} кг · зачётов: {2} ({3}) · {4}': 'WAF {0} · cat. {1} kg · competiciones: {2} ({3}) · {4}',
  'WAF: перевес {0} кг — см. весогонку.': 'WAF: exceso de {0} kg — ver el corte de peso.',
  'WAF: запас всего {0} кг до {1} — контроль веса.': 'WAF: margen total de {0} kg hasta {1} — control de peso.',
  'L/R: {0} (слабая {1} {2} / сильная {3})': 'L/R: {0} (débil {1} {2} / fuerte {3})',
  'Асимметрия {0}% — добивка слабой руки.': 'Asimetría {0}% — trabajo extra en el brazo débil.',
  'Бенчи → веса: {0}': 'Bench → pesos: {0}',
  Боковое: 'Lateral',
  'Тяжёлая пронация': 'Pronación pesada',
  пульсы: 'pulsos',
  'Дневник: {0}': 'Diario: {0}',
  'Авторегуляция: объём ×{0}, RIR+{1}.': 'Autorregulación: volumen ×{0}, RIR+{1}.',
  'CNS: {0} тяжёлых за 7 дней — план ×{1}.': 'CNS: {0} sesiones pesadas en 7 días — plan ×{1}.',
  'Суперматч: {0} раундов, TUT {1}с — {2}': 'Supermatch: {0} rondas, TUT {1}s — {2}',
  'Ремень: {0} удержаний — {1}': 'Correa: {0} sostenes — {1}',
  'Спарринг {0}%: {1}×{2}с, партнёр {3}{4} кг — {5}': 'Sparring {0}%: {1}×{2}s, compañero {3}{4} kg — {5}',
  'Спарринг: {0}': 'Sparring: {0}',
  'Спарринг 100%: в плане есть делод/тейпер/пик (нед {0}) — в эти недели 100% запрещён, только 70% (arm-sparring).':
    'Sparring 100%: el plan tiene descarga/taper/pico (sem {0}) — en esas semanas el 100% está prohibido, solo 70% (arm-sparring).',
  'Весогонка заблокирована гейтом безопасности: {0}': 'Corte de peso bloqueado por un filtro de seguridad: {0}',
  'Весогонка (осторожно): {0}': 'Corte de peso (cautela): {0}',
  'Близкий старт — держите side минимум, только техника+изометрия.':
    'Competición cercana — mantén el lateral al mínimo, solo técnica+isometría.',
  'Видео: {0}, петля X {1}, тип {2}': 'Vídeo: {0}, bucle X {1}, tipo {2}',
  'Помост {0}: попытки {1} кг (90/96/102% цели).': 'Plataforma {0}: intentos {1} kg (90/96/102% del objetivo).',
  'Матчап: {0}': 'Emparejamiento: {0}',
  'L/R сплит: {0}': 'Split L/R: {0}',
  'Table-IQ рычаг: {0}': 'Palanca Table-IQ: {0}',
  'Календарь: {0}': 'Calendario: {0}',
  'Цикл: {0} ({1}) — {2}. {3}': 'Ciclo: {0} ({1}) — {2}. {3}',
  'Цикл: {0}': 'Ciclo: {0}',
  'CoC-неделя: {0} — {1}': 'Semana CoC: {0} — {1}',
  'Плоская пирамида:': 'Pirámide plana:',
  'Плоская пирамида: {0}. {1}': 'Pirámide plana: {0}. {1}',
  'Ось: риск {0} ({1}). {2}': 'Eje: riesgo {0} ({1}). {2}',
  'Ось: {0}': 'Eje: {0}',
  'Медли: {0} Ротация недели → {1}.': 'Medley: {0} Rotación semanal → {1}.',
  'Факт: {0} = {1}.': 'Dato: {0} = {1}.',
  'Медли-факт: лучшие {0} = {1} ({2}).': 'Dato de medley: mejor {0} = {1} ({2}).',
  'FOR-отскок: {0} {1}': 'Rebote FOR: {0} {1}',
  'Разминка ({0}, {1} мин): {2} Чеклист: {3}.': 'Calentamiento ({0}, {1} min): {2} Lista: {3}.',
  'Нет сгонки: вес в категории или нет цели.': 'Sin pérdida de peso: el peso está en la categoría o no hay objetivo.',
  'Темп {0}%/нед выше цели {1}% — риск силы, добавить ккал.':
    'Ritmo {0}%/sem por encima del objetivo {1}% — riesgo de fuerza, añade kcal.',
  'Темп {0}%/нед ниже цели — не успеете, начать раньше.':
    'Ritmo {0}%/sem por debajo del objetivo — no llegarás, empieza antes.',
  'Сгонка {0} кг за {1} нед (−{2} кг/нед) — в плане.': 'Pérdida de peso {0} kg en {1} sem (−{2} kg/sem) — en el plan.',
  'Приоритет C: встроен в подготовку, отдельного тейпера нет.':
    'Prioridad C: integrado en la preparación, sin taper aparte.',
  'Тейпер {0} нед ({1}): объём ×0.65→×0.45, RIR+1/+2, side минимум, contest-sim в конце.':
    'Taper {0} sem ({1}): volumen ×0.65→×0.45, RIR+1/+2, lateral mínimo, contest-sim al final.',
  'WAF Worlds 2026 (26.10–07.11.2026, Нью-Дели): взвешивание за 24–30ч без допуска, L/R — разные дни.':
    'WAF Worlds 2026 (26.10–07.11.2026, Nueva Delhi): pesaje 24–30 h antes sin tolerancia, L/R en días distintos.',
  'East-vs-West: supermatch best-of-5/6, drain-план на поздние раунды.':
    'East-vs-West: supermatch best-of-5/6, plan de drain para las rondas finales.',
  'Super Series: этапы по имплементам — лестница + попытки 90/96/102 на каждый.':
    'Super Series: etapas por implemento — escalera + intentos 90/96/102 para cada uno.',
  'Локальный старт: обкатка процедуры + Table-IQ журнал.':
    'Competición local: ensayo del procedimiento + registro Table-IQ.',
  'T-{0} нед: фаза {1} ({2})': 'T-{0} sem: fase {1} ({2})',
  'Тейпер последние {0} нед.': 'Taper las últimas {0} sem.',
  'Без отдельного тейпера (C).': 'Sin taper aparte (C).',
  'Вес: {0}': 'Peso: {0}',
  'Вес: в категории.': 'Peso: en la categoría.',
  'Безопасность весогонки: {0}': 'Seguridad del corte de peso: {0}',
  'Финал: contest-sim неделя + чеклист (магнезия/ремень/60с на выход).':
    'Final: semana contest-sim + lista (magnesio/correa/60 s para salir).',
  'До старта {0} нед ({1}, {2}) · {3} {4}': 'Hasta la competición {0} sem ({1}, {2}) · {3} {4}',
  'Сила к Worlds': 'Fuerza hacia Worlds',
  'пронация/rising/hook-дриллы RPE8–9': 'ejercicios de pronación/rising/hook RPE8–9',
  'Тейпер Worlds': 'Taper Worlds',
  'объём ×0.65→×0.45, side минимум': 'volumen ×0.65→×0.45, lateral mínimo',
  'Пик Worlds': 'Pico Worlds',
  'contest-sim + взвешивание за 24–30ч': 'contest-sim + pesaje 24–30 h antes',
  'Лагерь supermatch': 'Campamento supermatch',
  'TUT-матчап + drain на поздние раунды': 'Matchup TUT + drain para las rondas finales',
  Тейпер: 'Taper',
  'техника + изометрия 10с': 'técnica + isometría 10 s',
  'Пик supermatch': 'Pico supermatch',
  'best-of-5/6, процедура Ready→Go': 'best-of-5/6, procedimiento Ready→Go',
  'Этап RT': 'Etapa RT',
  'support-объём RPE7 + лестница': 'volumen de soporte RPE7 + escalera',
  'Этап Axle': 'Etapa Axle',
  'трансфер RT→Axle ×1.35': 'transferencia RT→Axle ×1.35',
  'Этап Pinch/Hub': 'Etapa Pinch/Hub',
  'щипок + большой палец, встроен': 'pinza + pulgar, integrado',
  Финал: 'Final',
  'тейпер 2 + пик, попытки 90/96/102': 'taper 2 + pico, intentos 90/96/102',
  База: 'Base',
  'техника RPE7, стол 3/2/1, сухожилия': 'técnica RPE7, mesa 3/2/1, tendones',
  Армрестлинг: 'Lucha de brazos',
  Сбалансировано: 'Equilibrado',
  Сила: 'Fuerza',
  'Арм-план: {0} · {1} · {2} — {3} нед, сплит {4}': 'Plan de brazo: {0} · {1} · {2} — {3} sem, split {4}',
  '{0}: {1} нед': '{0}: {1} sem',
  'Хук: акцент супинация + брахиалис + cup + back pressure. Супинация ставьте первой.':
    'Hook: enfoque supinación + braquial + cup + back pressure. Pon la supinación primero.',
  'Топролл: пронация + rising + brachioradialis + back pressure. Rising — каждый стол-день.':
    'Toproll: pronación + rising + brachioradialis + back pressure. Rising cada día de mesa.',
  'Пресс: боковое + грудь/трицепс + плечо. Контроль кисти обязателен, не на блоке.':
    'Press: lateral + pecho/tríceps + hombro. El control de muñeca es obligatorio, no en polea.',
  'Сбалансировано: пронация/супинация, cup/rising, side/back — равномерно.':
    'Equilibrado: pronación/supinación, cup/rising, side/back — de forma uniforme.',
  'Армлифтинг: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + дробление (CoC) — не смешивать.':
    'Armlifting: soporte (Rolling Thunder/Axle) + pinza (Saxon/Hub) + aplastamiento (CoC) — no mezclar.',
  'Имплемент: {0}': 'Implemento: {0}',
  'Стол: сессии {0}% · минуты: {1} · объём: {2}%.': 'Mesa: sesiones {0}% · minutos: {1} · volumen: {2}%.',
  'Политика стола: цель задаёт долю сессий; минуты показываются только при наличии длительностей.':
    'Política de mesa: el objetivo determina la proporción de sesiones; los minutos se muestran solo si hay duraciones.',
  'Кондиционирование сухожилий {0} > лимита {1} (внутренняя эвристика) — спортивная работа до {2}/нед без капа':
    'Acondicionamiento de tendones {0} > límite {1} (heurística interna) — trabajo deportivo hasta {2}/sem sin tope',
  'Боковое давление {0} сетов/нед (пиковая неделя) — проверить humerus guard':
    'Presión lateral {0} series/sem (semana de pico) — revisar humerus guard',
  'Сессии стола <30% — для армрестлинга мало стола':
    'Sesiones de mesa <30% — poco trabajo de mesa para lucha de brazos',
  '⚠ Пик «{0}»{1}: эффективно {2}/нед (прямые {3} · косвенные {4} = {5}% прямых) > MRV {6}×1.15 — перебор в основном {7}.':
    '⚠ Pico «{0}»{1}: efectivo {2}/sem (directos {3} · indirectos {4} = {5}% de los directos) > MRV {6}×1.15 — exceso principalmente en {7}.',
  'Пик «{0}»: неделя {1} вне 1–{2} — приведена к {3}.': 'Pico «{0}»: semana {1} fuera de 1–{2} — ajustada a {3}.',
  'Пик «{0}»: приоритет «{1}» не A/B/C — принят B.': 'Pico «{0}»: prioridad «{1}» no es A/B/C — se asume B.',
  'Пик «{0}»: окно тейпера ({1} нед) выходит за старт плана — усечено.':
    'Pico «{0}»: la ventana de taper ({1} sem) sale del inicio del plan — truncada.',
  'Старт (нед {0})': 'Competición (sem {0})',
  'Дата старта некорректна (нужен YYYY-MM-DD) — даты не рассчитаны.':
    'Fecha de inicio no válida (se requiere YYYY-MM-DD) — fechas no calculadas.',
  'Пик/старт (тейпер)': 'Pico/competición (taper)',
  'Восстановление/делод': 'Recuperación/descarga',
  'База: объём и техника': 'Base: volumen y técnica',
  'Интенсификация: сила/стол': 'Intensificación: fuerza/mesa',
  'Блок {0}–{1} нед': 'Bloque {0}–{1} sem',
  'Годовой таймлайн: {0} нед, {1}, блоков — {2}; делод каждые {3} нед (практика/эвристика).':
    'Línea anual: {0} sem, {1}, bloques — {2}; descarga cada {3} sem (práctica/heurística).',
  'Пик «{0}» — неделя {1}, приоритет {2}, окно тейпера {3} нед (практика WAF-подхода).':
    'Pico «{0}» — semana {1}, prioridad {2}, ventana de taper {3} sem (práctica del enfoque WAF).',
  база: 'base',
  'делод/тейпер': 'descarga/taper',
  восстановление: 'recuperación',
  'ARM старт {0}: {1}': 'Competición ARM {0}: {1}',
  'Пик недели {0}, приоритет {1}. ARM годовой таймлайн (практика/эвристика).':
    'Semana de pico {0}, prioridad {1}. Línea anual ARM (práctica/heurística).',
  'ARM блок {0}–{1} нед: {2}': 'Bloque ARM {0}–{1} sem: {2}',
  '{0}. Фокус блока; план — практика/эвристика приложения.':
    '{0}. Foco del bloque; el plan es práctica/heurística de la aplicación.',
  'ARM годовой план': 'Plan anual ARM',
  'Даты не рассчитаны — укажите дату старта (YYYY-MM-DD).':
    'Fechas no calculadas — indica la fecha de inicio (YYYY-MM-DD).',
  'Только диагностика и безопасная изометрия без боли.': 'Solo diagnóstico e isometría segura sin dolor.',
  'Изометрия и безболевая активность, без нагрузки на сустав.': 'Isometría y actividad sin dolor, sin carga articular.',
  'Низкая нагрузка с контролем боли и достаточного отдыха.': 'Carga baja con control del dolor y descanso suficiente.',
  'Субмаксимальная нагрузка, RIR≥2, без соревновательных попыток.':
    'Carga submáxima, RIR≥2, sin intentos de competición.',
  'Контролируемый возврат к основной нагрузке.': 'Retorno controlado a la carga principal.',
  'Возврат к плановой нагрузке при зелёной готовности.': 'Retorno a la carga planificada con preparación verde.',
  'Острые симптомы': 'Síntomas agudos',
  'Региональный стоп-гейт': 'Filtro de parada regional',
  'Боль {0} ≥ {1}': 'Dolor {0} ≥ {1}',
  'Готовность красная': 'Preparación roja',
  'Недостаточно безболевых дней или нет данных': 'Insuficientes días sin dolor o sin datos',
  'Жёлтый сигнал: нагрузка ограничена': 'Señal amarilla: carga limitada',
  'Готовность не подтверждена зелёной: возврат ограничен': 'Preparación no confirmada verde: retorno limitado',
  'Переход к изометрии': 'Transición a isometría',
  'Переход к низкой нагрузке': 'Transición a carga baja',
  'Переход к субмаксимальной нагрузке': 'Transición a carga submáxima',
  'Без подтверждения врача только контролируемый возврат': 'Sin autorización médica, solo retorno controlado',
  'Контролируемый возврат': 'Retorno controlado',
  'Зелёные сигналы и достаточный безболевой период': 'Señales verdes y periodo sin dolor suficiente',
  'каталог ARM + практика/эвристика (не медицинская норма)':
    'catálogo ARM + práctica/heurística (no es una norma médica)',
  'каталог ARM + practice/heuristic (not a medical norm)':
    'catálogo ARM + práctica/heurística (no es una norma médica)',
  низкая: 'baja',
  средняя: 'media',
  высокая: 'alta',
  прямое: 'directo',
  частичное: 'parcial',
  общее: 'general',
  'базовая оценка по каталогу — нет специфичных флагов': 'evaluación base del catálogo — sin indicadores específicos',
  'семья {0}': 'familia {0}',
  'движение {0}': 'movimiento {0}',
  'семья {0} — общая': 'familia {0} — general',
  'нет table-семьи': 'sin familia de mesa',
  'сложность не указана': 'complejidad no indicada',
  'нет поля jointStress → medium': 'sin campo jointStress → medium',
  'не указано': 'no indicado',
  'пик +1': 'pico +1',
  'растянутая фаза +1': 'fase estirada +1',
  'пауза {0}с +1': 'pausa {0}s +1',
  'низкая усталость {0} +1': 'fatiga baja {0} +1',
  'высокая усталость {0} −1': 'fatiga alta {0} −1',
  'базовые 2/5 — флагов нет': 'base 2/5 — sin indicadores',
  'Эвристика каталога ARM: SFR {0}; tier {1}': 'Heurística del catálogo ARM: SFR {0}; tier {1}',
  'перенос на стол: {0} ({1});': 'transferencia a la mesa: {0} ({1});',
  'техника: {0} ({1});': 'técnica: {0} ({1});',
  'суставы: {0} ({1}).': 'articulaciones: {0} ({1}).',
  'SFR {0}/5 · Tier {1} · суставы: {2} · техника: {3} · стол: {4} · эвристика':
    'SFR {0}/5 · Tier {1} · articulaciones: {2} · técnica: {3} · mesa: {4} · heurística',
  'объём, сухожилия, техника': 'volumen, tendones, técnica',
  'Силовой блок': 'Bloque de fuerza',
  'интенсивность, дожим слабых точек': 'intensidad, remate de puntos débiles',
  Разгрузка: 'Descarga',
  'восстановление, суперкомпенсация': 'recuperación, supercompensación',
  'Пик/стейт': 'Pico/estado',
  'свежесть, специфика стола без отказа': 'frescura, especificidad de mesa sin fallo',
  'double: повторы +1/нед в блоке, вес +2.5% между блоками':
    'double: repeticiones +1/sem dentro del bloque, peso +2.5% entre bloques',
  'wave: тяжёлая/средняя/лёгкая недели внутри блока': 'wave: semanas pesada/media/ligera dentro del bloque',
  'Старт {0}': 'Competición {0}',
  'Старт Н{0} («{1}») без полного тейпера: окно пересекается с предыдущим — C-шарпенинг 85% за неделю.':
    'Competición S{0} («{1}») sin taper completo: la ventana se solapa con la anterior — C-sharpening 85% en una semana.',
  '🏁 Старт ({0}) Н{1} «{2}»: тейпер {3}%{4}.': '🏁 Competición ({0}) S{1} «{2}»: taper {3}%{4}.',
  '🏋️ База-якорь: {0}{1}': '🏋️ Base ancla: {0}{1}',
  '🏋️ База-якорь 1×/нед: присед/тяга/фермер — side-цепь, общий тонус и grip support.':
    '🏋️ Base ancla 1×/sem: sentadilla/tirón/farmer — cadena lateral, tono general y grip support.',
  'сигналы: высокая болезненность/низкая работоспособность → MEV −1':
    'señales: dolor muscular alto/rendimiento bajo → MEV −1',
  'сигналы: низкий памп + хорошая работоспособность → MEV +1': 'señales: pump bajo + buen rendimiento → MEV +1',
  'дневник: {0} ({1}{2})': 'diario: {0} ({1}{2})',
  'сигналы в равновесии → MEV без изменений': 'señales en equilibrio → MEV sin cambios',
  'расхождение сигналов и дневника → консервативно MEV −1':
    'divergencia entre señales y diario → conservadoramente MEV −1',
  '3-сигнальная калибровка: изменений нет': 'calibración de 3 señales: sin cambios',
  'MEV-калибровка v2 (3 сигнала: pump/soreness/performance) — эвристика/практика, не медицинская шкала.':
    'Calibración MEV v2 (3 señales: pump/soreness/performance) — heurística/práctica, no una escala médica.',
  'Дневниковые строки объединены с сигналами (консервативное согласование).':
    'Filas del diario combinadas con las señales (conciliación conservadora).',
  блок: 'bloque',
  гантель: 'mancuerna',
  штанга: 'barra',
  резина: 'goma',
  эспандер: 'expansor',
  'свой вес': 'peso corporal',
  'нет оборудования': 'sin equipo',
  мобильность: 'movilidad',
  'уже в плане': 'ya en el plan',
  'щадящая при усталости': 'suave en fatiga',
  мобильная: 'móvil',
  унилатеральная: 'unilateral',
  'специфика стола': 'especificidad de mesa',
  'чинит фазу срыва': 'corrige la fase de fallo',
  'угол вне диапазона — специфика': 'ángulo fuera de rango — específico',
  'VBT-стоп — статика': 'VBT parada — estática',
  'VBT-предупреждение — удержание': 'VBT advertencia — sostén',
  'мало стола — к столу': 'poca mesa — a la mesa',
  'новичку — мягкая': 'para principiante — suave',
  'уровень — тяжёлая': 'nivel — pesada',
  'точка слабой фазы': 'punto de fase débil',
  'топ по точке': 'top por punto',
  владелец: 'propietario',
  тренер: 'entrenador',
  атлет: 'atleta',
  наблюдатель: 'observador',
  'Ростер и роли — локальные метки состава для экспорта/учёта; это НЕ контроль доступа.':
    'La plantilla y los roles son etiquetas locales del equipo para exportación/registro; esto NO es control de acceso.',
  'Серверные таблицы/RLS/RPC не развёрнуты (нет доступа к Supabase), см. docs/ARM-SERVER-ROLES-RLS-PLAN — внешний блокер.':
    'Las tablas/RLS/RPC del servidor no están desplegadas (sin acceso a Supabase), ver docs/ARM-SERVER-ROLES-RLS-PLAN — bloqueador externo.',
  'Любой с доступом к устройству/бэкапу видит данные.': 'Cualquiera con acceso al dispositivo/backup ve los datos.',
  'Storage недоступен.': 'Storage no disponible.',
  Начальный: 'Inicial',
  Средний: 'Intermedio',
  Продвинутый: 'Avanzado',
  Элита: 'Élite',
  'Свежим, 3 попытки, лучший; гладкие стороны наружу, мел':
    'Fresco, 3 intentos, el mejor; lados lisos hacia fuera, magnesio',
  'Свежим, DOH без лямок, лучший из 3': 'Fresco, DOH sin correas, el mejor de 3',
  'Разминка легче, по 3 попытки каждой рукой, лучший': 'Calentamiento más ligero, 3 intentos con cada mano, el mejor',
  'Новый гриппер, вертикаль, лучший из 3': 'Gripper nuevo, vertical, el mejor de 3',
  'Свежим, лучший из 3 попыток': 'Fresco, el mejor de 3 intentos',
  'Боль не сохранена (Storage).': 'Dolor no guardado (Storage).',
  'Боль не сохранена: нужно согласие ARM на health-данные.':
    'Dolor no guardado: se requiere consentimiento ARM para datos de salud.',
  'Не удалось записать тренировку в дневник.': 'No se pudo escribir el entrenamiento en el diario.',
  'авто-сплит по daysPerWeek={0},': 'auto-split por daysPerWeek={0},',
  'Лимит времени сессии ({0} мин): убрано упражнений — {1}, сетов — {2} (эвристика бюджета).':
    'Límite de tiempo de sesión ({0} min): eliminados ejercicios — {1}, series — {2} (heurística de presupuesto).',
  'фаза {0}': 'fase {0}',
  старт: 'inicio',
  векторы: 'vectores',
  'сила стола': 'fuerza de mesa',
  фолы: 'faltas',
  'мода журнала: {0}': 'moda del diario: {0}',
  '🥋 Движение схватки: {0}': '🥋 Movimiento del combate: {0}',
  'фаза срыва: {0}': 'fase de fallo: {0}',
  'попытки: {0}': 'intentos: {0}',
  'Стоп:': 'Alto:',
};

export default DICT;
