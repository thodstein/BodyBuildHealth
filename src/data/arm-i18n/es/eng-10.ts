/** ARM ES словарь — партиция eng-10. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'StrengthLog 8-week (стол + база)': 'StrengthLog 8 semanas (mesa + base)',
  'Ф1 RPE 7–8, Ф2 RPE 8–9': 'Fase 1 RPE 7–8, Fase 2 RPE 8–9',
  'Объём −1 сет на базе в Ф2, специфика не режется':
    'Volumen −1 serie en la base en Fase 2, la especificidad no se recorta',
  'Ф1 (1–4) база умеренно, Ф2 (5–8) +5–10% на базе при закрытых повторах. Стол 1×/нед 20–30 мин не в отказ.':
    'Fase 1 (1–4) base moderada, Fase 2 (5–8) +5–10% en la base con repeticiones completadas. Mesa 1×/sem 20–30 min sin llegar al fallo.',
  'Table-Ready 12-week (сухожилия → стол)': 'Table-Ready 12 semanas (tendones → mesa)',
  'Ф1 RPE 6–7, Ф2 RPE 7–8, Ф3 RPE 9 (+isometrics)': 'Fase 1 RPE 6–7, Fase 2 RPE 7–8, Fase 3 RPE 9 (+isometrics)',
  'W12: объём −40%, интенсивность держать, без максимума': 'W12: volumen −40%, mantener intensidad, sin máximo',
  'Ф1 2×/нед tendon conditioning + лёгкий стол; Ф2 3×/нед нагрузка паттернов; Ф3 table-power (взрыв + pin-hold 10–15с).':
    'Fase 1 2×/sem acondicionamiento de tendones + mesa ligera; Fase 2 3×/sem carga de patrones; Fase 3 table-power (explosivo + pin-hold 10–15 s).',
  'По заданию: failure значит failure, RIR значит RIR':
    'Según lo indicado: failure significa failure, RIR significa RIR',
  'К 7-й нед (старт): день 1 −10%, день 2 −30%': 'Hacia la semana 7 (inicio): día 1 −10%, día 2 −30%',
  'Верховик: пронация + rising + back pressure. Стол 1×/нед жёстко, после зала (уставшим — как в бою).':
    'Toproll: pronación + rising + back pressure. Mesa 1×/sem fuerte, después del gimnasio (cansado — como en combate).',
  'СРЦ №4 верховик (12 микроциклов, силовой)': 'SRC n.º 4 toproll (12 microciclos, fuerza)',
  'Силовой: разминка/заминка ≤6 повт, волна нагрузки': 'Fuerza: calentamiento/enfriamiento ≤6 reps, onda de carga',
  'Каждая 4-я — делоад; микровеса': 'Cada 4.ª — descarga; microcargas',
  'Пн Вт Чт Сб. Вариативность + волнообразное циклирование. Точность ПМ 1–3 кг. Требует блок + ременная/толстая/угловая ручки.':
    'Lun Mar Jue Sáb. Variabilidad + ciclado ondulante. Precisión de 1RM 1–3 kg. Requiere bloque + manijas de correa/gruesa/angular.',
  'Кузница/Антонов (6 база + 8 предсоревн)': 'Kuznitsa/Antonov (6 base + 8 precompetición)',
  'База RPE 7, предсоревн RPE 8–9': 'Base RPE 7, precompetición RPE 8–9',
  'W14 лёгкая; для 1р–КМС→МС без слабых мест': 'W14 ligera; para 1.ª categoría–CMS→MS sin puntos débiles',
  'База 6н 3×/нед → предсоревн+соревн 8н 4×/нед. МСМК — только индивидуально.':
    'Base 6 sem 3×/sem → precompetición+competición 8 sem 4×/sem. MSIC — solo individual.',
  'Доброрезов 12-мес (12+12+8+12)': 'Dobrorezov 12 meses (12+12+8+12)',
  'Подгот RPE 6–7 → база 7–8 → сила 8–9 → специализация по технике':
    'Preparación RPE 6–7 → base 7–8 → fuerza 8–9 → especialización por técnica',
  'Делоад каждая 4-я внутри блоков': 'Descarga cada 4.ª dentro de los bloques',
  'Годичный каркас нач→сред: подгот 12 + база 12 + сила 8 + специализация 12. Для годового плана.':
    'Estructura anual principiante→intermedio: preparación 12 + base 12 + fuerza 8 + especialización 12. Para el plan anual.',
  'Grinder Hybrid 12 (full-body + хват)': 'Grinder Hybrid 12 (full-body + agarre)',
  'W1–4 объём, W5–8 топ-сеты 3–5, W9–12 дубли/синглы': 'W1–4 volumen, W5–8 top sets 3–5, W9–12 dobles/singles',
  'W12 тест-неделя опционально: RT max, Hub hold, Farmer hold':
    'W12 semana de test opcional: RT máx, Hub hold, Farmer hold',
  'Pull+хват / Ноги+хват / Push+хват + 1–2 grip-mini. Плюс дефицит/блоки/темп в силе.':
    'Pull+agarre / Piernas+agarre / Push+agarre + 1–2 grip-mini. Además déficit/bloques/tempo en fuerza.',
  'Рабочий RPE 7–8, вызов — негативы/партиалы': 'Trabajo RPE 7–8, reto — negativas/parciales',
  'W4 и W8: −40% объёма, без max и негативов': 'W4 y W8: −40% volumen, sin máx ni negativas',
  'База объёма + пик интенсивности. Эспандеры на разгибатели каждую сессию. Щипок/толстый гриф — обязательная подсобка, не аксессуар.':
    'Base de volumen + pico de intensidad. Muelles para extensores cada sesión. Pinza/barra gruesa — trabajo auxiliar obligatorio, no un accesorio.',
  'Н9–11 скоростные закрытия + удержания-изометрии 5–8с RPE 9–10':
    'S9–11 cierres de velocidad + isometrías de sostén 5–8 s RPE 9–10',
  'W4/W8/W12 делоады −40%; тест после 48–72ч отдыха': 'W4/W8/W12 descargas −40%; test tras 48–72 h de descanso',
  'Сертификационный трек. Тяжёлые/объёмные дни при 3×/нед. Мел — магнезия, не жидкий (правила IronMind).':
    'Ruta de certificación. Días pesados/de volumen a 3×/sem. Tiza — magnesio, no líquido (reglas IronMind).',
  'Н1 перегрузка RPE 8–9 11 сессий утро/вечер, Н2 откат −60%':
    'S1 sobrecarga RPE 8–9, 11 sesiones mañana/tarde, S2 retroceso −60%',
  'Н2 1–2 хвата/нед; ретест на 10–14 день': 'S2 1–2 sesiones de agarre/sem; retest en el día 10–14',
  'Только продвинутый/на курс с чистыми ЦНС/сухожилиями. Специализация — один домен, остальное поддержка.':
    'Solo avanzado / en ciclo con SNC/tendones limpios. Especialización — un dominio, el resto mantenimiento.',
  'Brzenk 1+1 (стол + лёгкий зал)': 'Brzenk 1+1 (mesa + gimnasio ligero)',
  'Стол ~1ч все углы не в отказ; зал 1×10–12 легко': 'Mesa ~1 h todos los ángulos sin fallo; gimnasio 1×10–12 suave',
  'Последний жёсткий стол за 2 нед, лёгкий зал до −1 нед': 'Última mesa fuerte a 2 sem, gimnasio ligero hasta −1 sem',
  'Минимализм элиты: сила — на столе, зал — ровный. Генетика/техника > объёма. Не для новичков без базы.':
    'Minimalismo de élite: fuerza en la mesa, gimnasio constante. Genética/técnica > volumen. No para principiantes sin base.',
  'Ларратт (стол 2× + кровоток)': 'Larratt (mesa 2× + flujo sanguíneo)',
  'Стол макс 2×; вне стола кровоток ~100 повт × ~9 кг': 'Mesa máx 2×; fuera de mesa flujo ~100 reps × ~9 kg',
  'Без PR в цикле; 17–18 тяжёлых синглов (высокая/низкая пронация + кистевой подъём) только свежими':
    'Sin PR en el ciclo; 17–18 singles pesados (pronación alta/baja + elevación de muñeca) solo fresco',
  'Восходящее давление/пронация/давление спиной/кистевой подъём + большой палец. Тыквенная рука при однополом зачёте. Никогда не срываться — техника чистая.':
    'Presión ascendente/pronación/presión de espalda/elevación de muñeca + pulgar. Mano calabaza en categoría del mismo sexo. Nunca soltar — técnica limpia.',
  'Синглы KTA (Кинни/Хорн, 6д/нед)': 'Singles KTA (Kinney/Horne, 6 días/sem)',
  'Синглы RPE 8–10; объём 40–50 → 70–80 синглов/нед': 'Singles RPE 8–10; volumen 40–50 → 70–80 singles/sem',
  'Н7–8 пик через день; негативы/пережим/удержания с ремнём + динамический большой палец каждую сессию':
    'S7–8 pico día por medio; negativas/sobrecierre/sostenes con correa + pulgar dinámico cada sesión',
  'Классика сертификации CoC: негативы + пережим + удержания с ремнём 5–7с. 6 дней подряд — только с чистыми сухожилиями, иначе тендинопатия.':
    'Clásico de certificación CoC: negativas + sobrecierre + sostenes con correa 5–7 s. 6 días seguidos — solo con tendones limpios, si no tendinopatía.',
  'PULL/ PUSH, жимы пирамидой 8-6-4-2-1 (макс в конце)': 'PULL/PUSH, presses en pirámide 8-6-4-2-1 (máx al final)',
  'W6 лёгкая; Ср — общая сила/восстановление, Вс — стол/спарринг':
    'W6 ligera; mié — fuerza general/recuperación, dom — mesa/sparring',
  'Пн PULL / Вт PUSH / Ср ОФП / Чт PULL / Пт PUSH / Вс стол. Side press wrist-wrench 3×10–15, жим/армейский пирамидой.':
    'Lun PULL / Mar PUSH / Mié GPP / Jue PULL / Vie PUSH / Dom mesa. Side press wrist-wrench 3×10–15, press/army press en pirámide.',
  'Ivakin ARM/HAND 4× (эталон топролла)': 'Ivakin ARM/HAND 4× (referencia del toproll)',
  'Руки 4–8 повт (Скотт 6–7×6–8), кисть 6–8 повт (5–6 сетов)':
    'Brazos 4–8 reps (Scott 6–7×6–8), muñeca 6–8 reps (5–6 series)',
  'Пн/Чт руки, Вт/Пт кисть; стол 1×/нед отдельно': 'Lun/Jue brazos, Mar/Vie muñeca; mesa 1×/sem aparte',
  'Тарас Ивакин (золотой стандарт топролла по Ларратту): руки и кисть в разные дни. Трицепс 4×6–8 обязателен (антагонист локтя).':
    'Taras Ivakin (estándar de oro del toproll según Larratt): brazos y muñeca en días distintos. Tríceps 4×6–8 obligatorio (antagonista del codo).',
  'GodsOfGrip RT-6 (% от max)': 'GodsOfGrip RT-6 (% del máx)',
  'Проценты от текущего max: повторы + холды на время':
    'Porcentajes del máx actual: repeticiones + sostenes por tiempo',
  'W6 тест-макс; таблица считает веса от введённого max (spreadsheet-методика)':
    'W6 test máx; la tabla calcula pesos desde el máx introducido (método spreadsheet)',
  'Платный spreadsheet-метод: вводишь max — получаешь веса (разминка + работа). Холды легче повторов — вес для повторов снижать.':
    'Método spreadsheet de pago: introduces el máx — obtienes pesos (calentamiento + trabajo). Los sostenes son más fáciles que las reps — baja el peso para reps.',
  'Horne basic 12 (3×/нед pinch/curl/wrist)': 'Horne basic 12 (3×/sem pinza/curl/muñeca)',
  'База RPE 6–7: pinch 3×20с, curls 3×15, wrist 3×15': 'Base RPE 6–7: pinza 3×20 s, curls 3×15, muñeca 3×15',
  'Делоад каждая 4-я; перчатки на щипок (кожа!), вес + по самочувствию — марафон, не спринт':
    'Descarga cada 4.ª; guantes para pinza (¡piel!), peso + según sensaciones — maratón, no sprint',
  'David Horne (многократный чемпион мира по хвату): 4 упражнения после обычной тренировки или отдельно. Снаряжение — минимум.':
    'David Horne (varias veces campeón mundial de agarre): 4 ejercicios tras un entrenamiento normal o aparte. Equipo — mínimo.',
  'Levan pyramid 4× (%1RM, 3ч)': 'Pirámide Levan 4× (%1RM, 3 h)',
  'Пирамида %1RM: x20@50 → x10@65 → x7@80 → x3@90; отдых 5–10 мин':
    'Pirámide %1RM: x20@50 → x10@65 → x7@80 → x3@90; descanso 5–10 min',
  'Стол 1×/мес; полная + частичная амплитуда; грудь/спина для общей силы':
    'Mesa 1×/mes; amplitud completa + parcial; pecho/espalda para fuerza general',
  'Saginashvili: база не меняется с 2010-х — бицепс+кисть+пронация тяжёлыми пирамидами. Объём элитный: масштабировать вниз, становая бьёт по запястьям.':
    'Saginashvili: la base no cambia desde los 2010 — bíceps+muñeca+pronación con pirámides pesadas. Volumen de élite: escalar hacia abajo, el peso muerto castiga las muñecas.',
  'День макс-силы + день динамики + день спецвыносливости (RPE/%1RM)':
    'Día de fuerza máxima + día de dinámica + día de resistencia especial (RPE/%1RM)',
  'Делоад каждая 4–6н: объём вниз, связки/эксцентрика лёгкая + мобильность':
    'Descarga cada 4–6 sem: volumen abajo, ligamentos/excéntrica ligera + movilidad',
  'Сессии с точной целью (пронация / back pressure / hook-статика), углы как на старте. Медиальный локоть — лимитер частоты.':
    'Sesiones con objetivo preciso (pronación / back pressure / estática de hook), ángulos como en el inicio. Codo medial — limitador de frecuencia.',
  'Межсезонье 10 (GPP → база → сила)': 'Pretemporada 10 (GPP → base → fuerza)',
  'GPP RPE 6–7 → база 7–8 → сила 8': 'GPP RPE 6–7 → base 7–8 → fuerza 8',
  'Н4/Н8 разгрузка 60%; стол 1×/нед втягивающий, без максимумов':
    'S4/S8 descarga 60%; mesa 1×/sem de entrada, sin máximos',
  'Каркас межсезонья: 3 нед GPP (связки/техника/восстановление) → 4 нед базы (объём, база-якорь LegsCore) → втягивание в силу. Без синглов и отказных подходов.':
    'Estructura de pretemporada: 3 sem GPP (ligamentos/técnica/recuperación) → 4 sem base (volumen, base-ancla LegsCore) → entrada a la fuerza. Sin singles ni series al fallo.',
  'связки, техника, аэробная база, бытовая готовность': 'ligamentos, técnica, base aeróbica, preparación cotidiana',
  База: 'Base',
  'объём предплечья/хвата, база-якорь, стол-техника': 'volumen de antebrazo/agarre, base-ancla, técnica de mesa',
  'Силовой старт': 'Inicio de fuerza',
  'интенсивность 8 RPE, подготовка к силовому блоку': 'intensidad 8 RPE, preparación para el bloque de fuerza',
  'Kingsmove 8 (защита: кисть-назад + containment)': 'Kingsmove 8 (defensa: muñeca atrás + containment)',
  'Н1–3 объём защиты 7–8; Н5–7 изо-удержания 8–9; Н8 пик':
    'S1–3 volumen de defensa 7–8; S5–7 isometrías de sostén 8–9; S8 pico',
  'Н4 −40% (кисть-назад только лёгкие изо); Н8 свежесть: 60% объёма, техника стола':
    'S4 −40% (muñeca atrás solo isometría ligera); S8 frescura: 60% volumen, técnica de mesa',
  'Специализация обороны: разгибатели кисти (kingsmove), containment пальцев, back pressure. 2 стола/нед — один защитный (сопротивление), один спарринг. Локоть — лимитер: при боли ≥4 только изометрия.':
    'Especialización en defensa: extensores de muñeca (kingsmove), containment de dedos, back pressure. 2 mesas/sem — una defensiva (resistencia), una de sparring. Codo — limitador: con dolor ≥4 solo isometría.',
  'База выносливости': 'Base de resistencia',
  'разгибатели кисти, containment, изо 15–20с': 'extensores de muñeca, containment, isometría 15–20 s',
  'Сила защиты': 'Fuerza de defensa',
  'кисть-назад под нагрузкой, back pressure 5–8': 'muñeca atrás bajo carga, back pressure 5–8',
  Пик: 'Pico',
  'свежесть, табличный стейт, без отказа': 'frescura, estado de mesa, sin fallo',
  'Hook + Press 8 (внутренний + боковой)': 'Hook + Press 8 (interno + lateral)',
  'Н1–3 cup/супинация 7–8; Н5–7 hook-тяга и press 8–9; Н8 пик':
    'S1–3 cup/supinación 7–8; S5–7 tirón de hook y press 8–9; S8 pico',
  'Н4 −40%; side — только изометрия/ремень; Н8 без максимумов бокового':
    'S4 −40%; lateral — solo isometría/correa; S8 sin máximos laterales',
  'Гибридная атака: hook (cup+супинация+брахиалис) и press-цепь (боковое, трицепс, плечо). Humerus-guard активен: side ≤ капа, RIR≥2. Стол 1×/нед с фокусом на старт из крюка.':
    'Ataque híbrido: hook (cup+supinación+braquial) y cadena de press (lateral, tríceps, hombro). Humerus-guard activo: lateral ≤ tope, RIR≥2. Mesa 1×/sem con foco en el inicio desde el hook.',
  'Объём hook/press': 'Volumen hook/press',
  'cup/супинация объём + press-цепь база': 'volumen cup/supinación + base de cadena de press',
  'Сила цепи': 'Fuerza de la cadena',
  'hook-тяга 5–8, press 8–10, старты': 'tirón de hook 5–8, press 8–10, inicios',
  'стартовая специфика, свежесть': 'especificidad de inicio, frescura',
  'Сезон WAF 16 (база → специфика → тейпер → пик)': 'Temporada WAF 16 (base → especificidad → taper → pico)',
  'Н1–6 база 6–7/7–8; Н7–14 специфика 8–9; Н15–16 тейпер/пик 5–7':
    'S1–6 base 6–7/7–8; S7–14 especificidad 8–9; S15–16 taper/pico 5–7',
  'Н4/Н11/Н15 разгрузки; Н16 пик 45% объёма, только старты и техника':
    'S4/S11/S15 descargas; S16 pico 45% volumen, solo inicios y técnica',
  'Полный сезон к Worlds: база 6 нед (GPP+объём) → специфика 8 нед (углы старта, матчапы) → тейпер 1 нед + пик. 2 стола/нед в специфике, 1 в базе. После старта — восстановительная неделя вместо Н1 нового цикла.':
    'Temporada completa hacia Worlds: base 6 sem (GPP+volumen) → especificidad 8 sem (ángulos de inicio, matchups) → taper 1 sem + pico. 2 mesas/sem en especificidad, 1 en base. Tras la competición — semana de recuperación en lugar de S1 del nuevo ciclo.',
  'GPP, объём, база-якорь, техника старта': 'GPP, volumen, base-ancla, técnica de inicio',
  Специфика: 'Especificidad',
  'углы и матчапы, интенсивность 8–9, стол 2×': 'ángulos y matchups, intensidad 8–9, mesa 2×',
  Сила: 'Fuerza',
  'пиковые веса 5–6, скорость/strain': 'pesos pico 5–6, velocidad/strain',
  'Тейпер/Пик': 'Taper/Pico',
  'разгрузка + стейт к дате старта': 'descarga + estado para la fecha de competición',
  'RT-лестница 8 (% от max, Rolling Thunder)': 'Escalera RT 8 (% del máx, Rolling Thunder)',
  'Vol Н1–3: 70–80%×6–8; Int Н5–7: 85–95%×3–5 + синглы; Н8 тест':
    'Vol S1–3: 70–80%×6–8; Int S5–7: 85–95%×3–5 + singles; S8 test',
  'Н4 −40% (техника хвата); Н8 тест-макс после 48–72ч отдыха':
    'S4 −40% (técnica de agarre); S8 test máx tras 48–72 h de descanso',
  'Классическая %-лестница Rolling Thunder от текущего максимума: объём → интенсивность → синглы → тест. Каждая тяга DOH без лямок, магнезия; хват-экстензоры и pinch — обязательная подсобка, не аксессуар.':
    'Escalera % clásica de Rolling Thunder desde el máximo actual: volumen → intensidad → singles → test. Cada tirón DOH sin correas, magnesio; extensores de agarre y pinza — trabajo auxiliar obligatorio, no un accesorio.',
  'Объём RT': 'Volumen RT',
  '70–80% базовый объём, кожура/техника хвата': '70–80% volumen básico, piel/técnica de agarre',
  '% лестница': '% escalera',
  '85–95% тройки → синглы, пик силы хвата': '85–95% triples → singles, pico de fuerza de agarre',
  'Тест-пик': 'Pico de test',
  'макс RT, стейт, разгрузка перед тестом': 'RT máx, estado, descarga antes del test',
  'Axle + Pinch 10 (двухснарядный)': 'Axle + Pinch 10 (dos implementos)',
  'Н1–3 Axle 70–80%, Saxon/Hub 5–8; Н5–8 85–95% тройки; Н10 тест':
    'S1–3 Axle 70–80%, Saxon/Hub 5–8; S5–8 85–95% triples; S10 test',
  'Н4/Н9 −40%; Axle и Pinch в разные дни, кожа рук — лимитер частоты':
    'S4/S9 −40%; Axle y Pinch en días distintos, piel de las manos — limitador de frecuencia',
  'Двухснарядная подготовка Axle + Saxon/Pinch: две несовместимые адаптации (support DOH и щипок) развиваются параллельно на разных днях. Hub/Euro — подсобка. Тест обоих снарядов в Н10 с 72ч отдыха.':
    'Preparación de dos implementos Axle + Saxon/Pinch: dos adaptaciones incompatibles (support DOH y pinza) se desarrollan en paralelo en días distintos. Hub/Euro — trabajo auxiliar. Test de ambos implementos en S10 con 72 h de descanso.',
  'Axle база': 'Base Axle',
  'DOH тяга 70–80%, хват-поддержка объём': 'Tirón DOH 70–80%, volumen de agarre-soporte',
  'щипок 5–8, Hub/Euro подсобка, % рост': 'pinza 5–8, Hub/Euro auxiliar, % crecimiento',
  'Пик/тест': 'Pico/test',
  'разгрузка + тест Axle и Pinch': 'descarga + test de Axle y Pinch',
  'Женская база 8 (предплечье + хват)': 'Base femenina 8 (antebrazo + agarre)',
  'RPE 6–7 база, без отказа; стол 1×/нед техника': 'RPE 6–7 base, sin fallo; mesa 1×/sem técnica',
  'Н4 −40%; цикл — объём мягче на 15–20% (сухожилия/связки), железо-контроль при дефиците':
    'S4 −40%; ciclo — volumen más suave en 15–20% (tendones/ligamentos), control de hierro en déficit',
  'Стартовая женская база: техника стола, cup/supination/хват без отказных подходов, база-якорь для side-цепи. Если на дефиците (подготовка к сцене) — объём по нижней границе, белок ≥2 г/кг, контроль железа/ферритина.':
    'Base femenina inicial: técnica de mesa, cup/supinación/agarre sin series al fallo, base-ancla para la cadena lateral. Si está en déficit (preparación de escena) — volumen en el límite inferior, proteína ≥2 g/kg, control de hierro/ferritina.',
  Втягивание: 'Entrada',
  'техника хвата и стола, связки, RPE 6–7': 'técnica de agarre y mesa, ligamentos, RPE 6–7',
  'объём предплечья/хвата, база-якорь, лёгкая сила': 'volumen de antebrazo/agarre, base-ancla, fuerza ligera',
  'Возврат после травмы 6 (tendon-first)': 'Retorno tras lesión 6 (tendon-first)',
  'RPE 5–6, без отказа и синглов; боль ≤3 по ходу и <3 утром':
    'RPE 5–6, sin fallo ni singles; dolor ≤3 durante y <3 por la mañana',
  'Н4 разгрузка; при боли >3 — шаг назад на 1 неделю (PMM-принцип)':
    'S4 descarga; con dolor >3 — paso atrás de 1 semana (principio PMM)',
  'Возврат после травмы локтя/кисти: изометрии и лёгкая изотоническая работа, эксцентрика 3с, никаких максимумов и стола. Прогресс = безболезненное повторение; при рецидиве — к врачу, не «дотерпеть».':
    'Retorno tras lesión de codo/muñeca: isometrías y trabajo isotónico ligero, excéntrica 3 s, sin máximos ni mesa. Progreso = repetición sin dolor; si recurre — al médico, no «aguantar».',
  Реадаптация: 'Readaptación',
  'изометрия 20–30с, лёгкая эксцентрика, контроль боли': 'isometría 20–30 s, excéntrica ligera, control del dolor',
  'лёгкая сила 5–8, связки, техника без стола': 'fuerza ligera 5–8, ligamentos, técnica sin mesa',
  'Цикл не найден — пропуск (strict_skip).': 'Ciclo no encontrado — omisión (strict_skip).',
  'Цикл {0}: exact {1} нед.': 'Ciclo {0}: exact {1} sem.',
  'Окно {0} > цикла {1}: требуется согласие на растяжение фаз (exact — первые {2} нед).':
    'Ventana {0} > ciclo {1}: se requiere consentimiento para estirar fases (exact — primeras {2} sem).',
  'Окно {0} < цикла {1}: требуется согласие на сжатие (exact — весь цикл {2} нед, окно будет переписано).':
    'Ventana {0} < ciclo {1}: se requiere consentimiento para comprimir (exact — todo el ciclo {2} sem, la ventana se reescribirá).',
  'консенсус экспертов': 'consenso de expertos',
  обзор: 'revisión',
  'позиция общества': 'posición de la sociedad',
  наблюдательное: 'observacional',
  'Это не медицинская рекомендация, не диагноз и не персональный план питания: приложение не рассчитывает и не назначает':
    'Esto no es una recomendación médica, ni un diagnóstico ni un plan de alimentación personal: la app no calcula ni prescribe',
  'калории, граммы белка, добавки или препараты. Числа из исследований приведены как цитата источника, а не как ваша норма.':
    'calorías, gramos de proteína, suplementos o fármacos. Las cifras de estudios se citan como fuente, no como tu norma.',
  'При стойкой усталости, болях, травмах или расстройстве пищевого поведения — обратитесь к врачу/спортивному диетологу.':
    'Con fatiga persistente, dolores, lesiones o trastorno de la conducta alimentaria — consulta a un médico/dietista deportivo.',
  'ARM-специфичных РКИ по сну и питанию нет; перенос общих рекомендаций на армрестлинг ограничен.':
    'No hay ECA específicos de ARM sobre sueño y nutrición; transferir recomendaciones generales al armwrestling es limitado.',
  'Walsh 2021 · консенсус экспертов по сну атлетов': 'Walsh 2021 · consenso de expertos sobre el sueño de los atletas',
  'Элитные атлеты часто спят <7 ч/ночь и с фрагментацией сна; одна ночь без сна снижает результативность,':
    'Los atletas de élite a menudo duermen <7 h/noche y con fragmentación del sueño; una noche sin dormir reduce el rendimiento,',
  'а влияние частичного ограничения сна 1–3 ночи изучено недостаточно. Универсальные «7–9 ч» для всех вряд ли оптимальны —':
    'y el efecto de la restricción parcial del sueño durante 1–3 noches está insuficientemente estudiado. Las «7–9 h» universales para todos difícilmente son óptimas —',
  'рекомендуют индивидуальный подход с учётом ощущаемой потребности во сне.':
    'recomiendan un enfoque individual teniendo en cuenta la necesidad percibida de sueño.',
  'Консенсус экспертов (не РКИ): авторы отмечают нехватку контролируемых исследований и данных по женщинам; это не норма сна для конкретного человека.':
    'Consenso de expertos (no ECA): los autores señalan la falta de estudios controlados y de datos sobre mujeres; esto no es una norma de sueño para una persona concreta.',
  'Milewski 2014 · сон и травмы у подростков-атлетов': 'Milewski 2014 · sueño y lesiones en atletas adolescentes',
  'В выборке 112 подростков-атлетов (12–18 лет) спящие в среднем <8 ч/ночь в 1,7 раза чаще имели спортивную травму,':
    'En una muestra de 112 atletas adolescentes (12–18 años), los que dormían en promedio <8 h/noche tuvieron una lesión deportiva 1,7 veces más a menudo,',
  'чем спящие ≥8 ч (95% ДИ 1,0–3,0; P=0,04; многофакторный анализ); часы сна и класс школы — лучшие независимые предикторы травм.':
    'que los que dormían ≥8 h (IC del 95% 1,0–3,0; P=0,04; análisis multivariante); las horas de sueño y el curso escolar — los mejores predictores independientes de lesiones.',
  'Одношкольный опрос + ретроспективные записи травм (Level III): связь, а не причинность; сон по самоотчёту.':
    'Encuesta de una sola escuela + registros retrospectivos de lesiones (Level III): asociación, no causalidad; sueño autoinformado.',
  'Charest & Grandner 2020 · обзор «сон и результативность»':
    'Charest & Grandner 2020 · revisión «sueño y rendimiento»',
  'Сон — часть оптимизации результативности: влияет на физическую и когнитивную работоспособность, риск травм,':
    'El sueño es parte de la optimización del rendimiento: afecta la capacidad física y cognitiva, el riesgo de lesiones,',
  'восстановление и психическое здоровье; плохой сон у элитных атлетов распространён.':
    'la recuperación y la salud mental; el mal sueño en atletas de élite es frecuente.',
  'Нарративный обзор, не РКИ и не ARM-специфичное исследование.':
    'Revisión narrativa, no un ECA y no un estudio específico de ARM.',
  'Относительный энергодефицит в спорте (REDs) — синдром неблагоприятных последствий для здоровья и результативности':
    'El déficit energético relativo en el deporte (REDs) es un síndrome de consecuencias adversas para la salud y el rendimiento',
  'у женщин и мужчин при низкой энергодиступности (энергия рациона не покрывает энерготраты тренировок). В консенсусе —':
    'en mujeres y hombres con baja disponibilidad energética (la energía de la dieta no cubre el gasto energético del entrenamiento). En el consenso —',
  'обновлённые модели REDs, рекомендации по безопасной оценке состава тела и клинический инструмент REDs CAT2.':
    'modelos actualizados de REDs, recomendaciones para una evaluación segura de la composición corporal y la herramienta clínica REDs CAT2.',
  'Консенсус IOC; REDs CAT2 — клинический инструмент (скрининг и врач), а не самодиагностика; приложение не ставит диагноз и не назначает лечение.':
    'Consenso IOC; REDs CAT2 es una herramienta clínica (cribado y médico), no autodiagnóstico; la app no diagnostica ni prescribe tratamiento.',
  'Torstveit 2023 · профилактика REDs (IOC)': 'Torstveit 2023 · prevención de REDs (IOC)',
  'Профилактика REDs строится на снижении воздействия проблемной низкой энергодиступности: образование, отказ от':
    'La prevención de REDs se basa en reducir la exposición a una baja disponibilidad energética problemática: educación, evitar',
  'переоценки веса и «сухости» (особенно у молодых и субэлитных атлетов) и раннее выявление признаков.':
    'sobrevalorar el peso y la «sequedad» (especialmente en atletas jóvenes y subélite) y la detección temprana de signos.',
  'Нарративный обзор подгруппы IOC; не персональный план питания и не диагностический чек-лист.':
    'Revisión narrativa de un subgrupo del IOC; no es un plan de alimentación personal ni una lista de verificación diagnóstica.',
  'Единого валидированного диагностического теста REDs нет. REDs CAT2 — трёхшаговый процесс: скрининг →':
    'No existe una prueba diagnóstica validada única para REDs. REDs CAT2 es un proceso de tres pasos: cribado →',
  'стратификация тяжести/риска → диагноз и план лечения у врача вместе с атлетом, тренером и командой.':
    'estratificación de gravedad/riesgo → diagnóstico y plan de tratamiento con un médico junto con el atleta, el entrenador y el equipo.',
  'Клинический инструмент; без врача не используется для диагноза и не заменяет обследование.':
    'Herramienta clínica; sin médico no se usa para diagnóstico y no sustituye a una exploración.',
  'Delany 2025 · обзор консенсусов по массе/составу тела':
    'Delany 2025 · revisión de consensos sobre masa/composición corporal',
  'Обзор 73 документов экспертных групп: индивидуальные, реалистичные и здоровье-ориентированные цели; постепенные изменения':
    'Revisión de 73 documentos de grupos de expertos: objetivos individuales, realistas y orientados a la salud; cambios graduales',
  '(пример из источников — потеря жира 0,5–1,0 кг/нед); поддержание энергодиступности выше 30 ккал/кг тощей массы/сут;':
    '(ejemplo de las fuentes — pérdida de grasa 0,5–1,0 kg/sem); mantener la disponibilidad energética por encima de 30 kcal/kg de masa magra/día;',
  'белок 1,6–2,4 г/кг/сут за 4–6 приёмов; углеводы 3–12 г/кг/сут под тренировочные задачи.':
    'proteína 1,6–2,4 g/kg/día en 4–6 comidas; carbohidratos 3–12 g/kg/día según las tareas de entrenamiento.',
  'Свод экспертных рекомендаций, а не индивидуальная прескрипция; числа приведены как в источнике и не являются назначением приложения.':
    'Resumen de recomendaciones de expertos, no una prescripción individual; las cifras se dan como en la fuente y no son una prescripción de la app.',
  'Для большинства тренирующихся достаточно 1,4–2,0 г белка/кг/сут; в гипокалорийных периодах силовым атлетам может':
    'Para la mayoría de los entrenados basta con 1,4–2,0 g de proteína/kg/día; en periodos hipocalóricos los atletas de fuerza pueden',
  'требоваться 2,3–3,1 г/кг/сут для сохранения тощей массы; приёмы белка распределяют каждые 3–4 ч.':
    'necesitar 2,3–3,1 g/kg/día para conservar la masa magra; las comidas de proteína se distribuyen cada 3–4 h.',
  'Позиция ISSN (обзор литературы), не персональная дозировка; приложение не считает граммы и не назначает добавки.':
    'Posición ISSN (revisión de literatura), no dosificación personal; la app no cuenta gramos ni prescribe suplementos.',
  'Вид, количество и время приёма еды, жидкости и добавок влияют на здоровье, результативность и восстановление;':
    'El tipo, la cantidad y el momento de ingerir alimentos, líquidos y suplementos afectan la salud, el rendimiento y la recuperación;',
  'стратегии питания подбираются под спортсмена и вид спорта.':
    'las estrategias de nutrición se eligen según el atleta y el deporte.',
  'Общее спортивное питание (не армрестлинг-специфично); не персональный план и не дозирование добавок.':
    'Nutrición deportiva general (no específica de armwrestling); no es un plan personal ni dosificación de suplementos.',
  'Диеты для снижения массы различаются величиной и линейностью дефицита энергии и составом БЖУ; факторы подбирают':
    'Las dietas para reducir peso difieren en el tamaño y la linealidad del déficit energético y en la composición de macronutrientes; los factores se eligen',
  'индивидуально под предпочтения, переносимость и цели. Позиция не рассматривает острую дегидратационную сгонку, препараты и бариатрию.':
    'individualmente según preferencias, tolerancia y objetivos. La posición no considera el corte de peso agudo por deshidratación, fármacos ni cirugía bariátrica.',
  'Позиция ISSN 2026; не протокол сгонки к взвешиванию и не персональная прескрипция.':
    'Posición ISSN 2026; no es un protocolo de corte de peso para el pesaje ni una prescripción personal.',
  'Öğümsöğütlü 2026 · переломы плеча в армрестлинге (видеоанализ)':
    'Öğümsöğütlü 2026 · fracturas de húmero en armwrestling (análisis de vídeo)',
  '74 видео переломов диафиза плеча в армрестлинге сравнили с 74 травмированными соперниками: переломы чаще возникали':
    '74 vídeos de fracturas de la diáfisis del húmero en armwrestling se compararon con 74 rivales lesionados: las fracturas ocurrieron más a menudo',
  'при повороте туловища в сторону атаки (p<0,001) и при нарушении оси «кисть–локоть–плечо»/заднем положении кисти':
    'al girar el tronco hacia el lado del ataque (p<0,001) y al romperse el eje «muñeca–codo–hombro»/posición posterior de la muñeca',
  'относительно плеча (81,1% случаев; p<0,001); в защитной зоне — 62,2% переломов.':
    'respecto al hombro (81,1% de los casos; p<0,001); en la zona defensiva — 62,2% de las fracturas.',
  'Наблюдательное видеоисследование (Level 4): связь, а не доказательство причинности; это не медицинская рекомендация и не «безопасная техника».':
    'Estudio observacional de vídeo (Level 4): asociación, no prueba de causalidad; no es una recomendación médica ni una «técnica segura».',
  'Сон и восстановление': 'Sueño y recuperación',
  'Сон — базовая часть восстановления и профилактики травм. Универсальной «нормы часов» нет: ориентир индивидуализируют':
    'El sueño es parte básica de la recuperación y la prevención de lesiones. No existe una «norma de horas» universal: la referencia se individualiza',
  'под ощущаемую потребность во сне, а хронический недосып бьёт по результативности и риску травм.':
    'según la necesidad percibida de sueño, y la falta crónica de sueño golpea el rendimiento y el riesgo de lesiones.',
  'Держите стабильное время подъёма и отхода ко сну — особенно в недели пиковых нагрузок и перед стартом.':
    'Mantén un horario estable de despertar y acostarse — especialmente en semanas de cargas pico y antes de la competición.',
  'Не жертвуйте сном ради лишней тренировки или «добивки» объёма: недосып снижает результативность и повышает риск травм.':
    'No sacrifiques sueño por un entrenamiento extra o por «añadir» volumen: la falta de sueño reduce el rendimiento y aumenta el riesgo de lesiones.',
  'Подросткам (<18) высыпаться особенно важно: в исследовании сон <8 ч/ночь ассоциировался с травмами (связь, не причинность).':
    'Para los adolescentes (<18) dormir suficiente es especialmente importante: en el estudio, el sueño <8 h/noche se asoció con lesiones (asociación, no causalidad).',
  'Если сон хронически короткий или фрагментированный — наладьте гигиену сна и обсудите это с врачом, а не компенсируйте кофеином.':
    'Si el sueño es crónicamente corto o fragmentado — mejora la higiene del sueño y coméntalo con un médico, no lo compenses con cafeína.',
  'Энергодиступность и REDs': 'Disponibilidad energética y REDs',
  'Хроническая низкая энергодиступность (еда не покрывает тренировочные энерготраты) ухудшает здоровье и результативность':
    'La baja disponibilidad energética crónica (la comida no cubre el gasto energético del entrenamiento) empeora la salud y el rendimiento',
  'у женщин и мужчин. Профилактика и раннее выявление — приоритет; приложение не диагностирует REDs.':
    'en mujeres y hombres. La prevención y la detección temprana son prioridad; la app no diagnostica REDs.',
  'В фазе снижения веса следите за самочувствием: постоянная усталость, падение результатов, частые травмы, проблемы со сном или настроением — повод остановить дефицит и обратиться к врачу или спортивному диетологу.':
    'En la fase de reducción de peso vigila cómo te sientes: fatiga constante, caída de resultados, lesiones frecuentes, problemas de sueño o de ánimo — motivo para detener el déficit y consultar a un médico o dietista deportivo.',
  'Не копируйте «сгонку» из соцсетей и не урезайте питание «до минимума»: это зона риска REDs.':
    'No copies el «corte de peso» de las redes sociales y no recortes la alimentación «al mínimo»: es la zona de riesgo de REDs.',
  'Оценку REDs и состава тела проводит специалист (REDs CAT2 — клинический инструмент); диагноз ставит врач, а не приложение.':
    'La evaluación de REDs y de la composición corporal la realiza un especialista (REDs CAT2 es una herramienta clínica); el diagnóstico lo hace un médico, no la app.',
  'Не переоценивайте вес и «сухость»: экспертные группы советуют здоровье-ориентированные цели и постепенные изменения.':
    'No sobrevalores el peso y la «sequedad»: los grupos de expertos aconsejan objetivos orientados a la salud y cambios graduales.',
  'Состав тела: измерения без фанатизма': 'Composición corporal: mediciones sin fanatismo',
  'Состав тела — инструмент контроля динамики, а не самоцель. Экспертные группы советуют постепенные, реалистичные и':
    'La composición corporal es una herramienta de control de la dinámica, no un fin en sí misma. Los grupos de expertos aconsejan objetivos graduales, realistas y',
  'здоровье-ориентированные цели, а не гонку за цифрой на весах.':
    'orientados a la salud, no una carrera por el número en la báscula.',
  'Меряйте в одинаковых условиях (одно устройство, время дня, режим воды и еды) и смотрите на тренд за недели, а не на один замер.':
    'Mide en las mismas condiciones (mismo dispositivo, hora del día, pauta de agua y comida) y mira la tendencia de semanas, no una sola medición.',
  'Резкие изменения рациона и «сушки» без специалиста — риск для силы, сухожилий и здоровья; цели должны быть постепенными.':
    'Cambios bruscos de dieta y «definición» sin especialista — riesgo para la fuerza, los tendones y la salud; los objetivos deben ser graduales.',
  'Быстрые отвесы и «сгонка» воды не равны потере жира и не делают технику безопаснее.':
    'Las bajadas rápidas y el «corte de agua» no equivalen a pérdida de grasa y no hacen la técnica más segura.',
  'Для оценки состава тела и плана снижения веса используйте рекомендации спортивного диетолога/врача, а не приложение.':
    'Para evaluar la composición corporal y el plan de reducción de peso usa las recomendaciones de un dietista deportivo/médico, no la app.',
  'Белок и топливо для тренировок': 'Proteína y combustible para el entrenamiento',
  'Экспертные позиции сходятся: важнее достаточный белок и энергия в течение дня, чем «волшебное окно» или конкретная диета.':
    'Las posiciones expertas coinciden: importan más suficiente proteína y energía a lo largo del día que una «ventana mágica» o una dieta concreta.',
  'Числа из источников — ориентир специалистов, а не персональное назначение приложения.':
    'Las cifras de las fuentes son una referencia de especialistas, no una prescripción personal de la app.',
  'Распределяйте белок по нескольким приёмам пищи в течение дня, а не одной большой порцией вечером.':
    'Distribuye la proteína en varias comidas a lo largo del día, no en una sola porción grande por la noche.',
  'В период снижения веса белок и энергия особенно важны для сохранения мышц — обсудите рацион со специалистом.':
    'En el periodo de reducción de peso la proteína y la energía son especialmente importantes para conservar músculo — comenta la dieta con un especialista.',
  'Добавки — не магия: приложение не назначает дозы и препараты; любые добавки — с врачом/диетологом и проверкой состава.':
    'Los suplementos no son magia: la app no prescribe dosis ni fármacos; cualquier suplemento — con médico/dietista y comprobando la composición.',
  'Нужны цифры под ваш вес и цель — к спортивному диетологу: приложение осознанно не считает калории и граммы белка.':
    'Si necesitas cifras para tu peso y objetivo — acude a un dietista deportivo: la app deliberadamente no cuenta calorías ni gramos de proteína.',
  'Плечо в армрестлинге: опасные положения': 'El hombro en armwrestling: posiciones peligrosas',
  'Видеоанализ 74 переломов диафиза плеча в армрестлинге связывает травмы с поворотом туловища в сторону атаки и':
    'El análisis de vídeo de 74 fracturas de la diáfisis del húmero en armwrestling relaciona las lesiones con el giro del tronco hacia el lado del ataque y',
  'нарушением оси «кисть–локоть–плечо». Это фактор риска из наблюдений, а не «безопасная техника».':
    'la rotura del eje «muñeca–codo–hombro». Es un factor de riesgo de observaciones, no una «técnica segura».',
  'Держите кисть, локоть и плечо в одной плоскости и не «скручивайте» корпус в сторону атаки через руку.':
    'Mantén la muñeca, el codo y el hombro en un mismo plano y no «retuerzas» el tronco hacia el lado del ataque a través del brazo.',
  'При резкой боли или хрусте в плече во время борьбы — немедленно прекратите нагрузку и обратитесь за медицинской помощью.':
    'Con dolor agudo o un crujido en el hombro durante el combate — detén inmediatamente la carga y busca atención médica.',
  'Разбирайте технику с тренером; это наблюдение о факторах риска, а не гарантия безопасности и не медицинская рекомендация.':
    'Revisa la técnica con un entrenador; esto es una observación sobre factores de riesgo, no una garantía de seguridad ni una recomendación médica.',
  'Практика армлифтинга: снарядные протоколы и тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.':
    'Práctica de armlifting: protocolos de implementos y esquemas de entrenamiento con ejercicios del catálogo ARM; no es una norma médica ni un estudio clínico.',
  'Методика проекта: структура собрана из фаз ARM-планировщика и каталога упражнений; не медицинская норма и не клиническое исследование.':
    'Metodología del proyecto: la estructura se compone de fases del planificador ARM y del catálogo de ejercicios; no es una norma médica ni un estudio clínico.',
  'Rolling Thunder — база': 'Rolling Thunder — base',
  'Поддержка хвата на вращающейся ручке и предплечье': 'Soporte de agarre en manija giratoria y antebrazo',
  'Rolling Thunder — тяжёлая': 'Rolling Thunder — pesada',
  'Тяга RT на 3–5 повторов, RIR 1–2': 'Tirón RT de 3–5 repeticiones, RIR 1–2',
  'Толстый гриф + поддержка': 'Barra gruesa + soporte',
  'Fat bar, фермер и предплечье для общей базы хвата': 'Fat bar, farmer y antebrazo para una base general de agarre',
  'Хват — техника': 'Agarre — técnica',
  'RT в техническом режиме, разгибатели и containment': 'RT en modo técnico, extensores y containment',
  'Rolling Thunder — выносливость': 'Rolling Thunder — resistencia',
  'Длинные подходы RT, ролик и containment': 'Series largas de RT, rodillo y containment',
  'Apollon Axle — база': 'Apollon Axle — base',
  'Толстый гриф 2″ без лямок, умеренные повторы': 'Barra gruesa de 2″ sin correas, repeticiones moderadas',
  'Apollon Axle — тяжёлая': 'Apollon Axle — pesada',
  'Axle 3–5 повторов + fat bar как объёмная база': 'Axle 3–5 repeticiones + fat bar como base de volumen',
  'Axle — поддержка': 'Axle — soporte',
  'Толстый гриф, фермер и сгибатели локтя': 'Barra gruesa, farmer y flexores del codo',
  'Axle — техника': 'Axle — técnica',
  'Технические подходы на 2″ грифе и разгибатели': 'Series técnicas en barra de 2″ y extensores',
  'Щипок — база': 'Pinza — base',
  'Saxon bar и удержание блинов в умеренном объёме': 'Saxon bar y sostén de discos en volumen moderado',
  'Щипок — Saxon тяжёлый': 'Pinza — Saxon pesado',
  'Saxon bar на 3–5 повторов + удержание блинов': 'Saxon bar a 3–5 repeticiones + sostén de discos',
  'Щипок — блок 80мм': 'Pinza — bloque de 80 mm',
  'Pinch Block 80 мм и удержание, контроль пальцев': 'Pinch Block 80 mm y sostén, control de dedos',
  'Щипок — поддержка': 'Pinza — soporte',
  'Удержание блинов, предплечье и большой палец': 'Sostén de discos, antebrazo y pulgar',
  'Hub — база': 'Hub — base',
  'Hub-щипок и блины, умеренные холды': 'Pinza Hub y discos, sostenes moderados',
  'Hub — тяжёлый': 'Hub — pesado',
  'Hub и Little Big Horn: холды максимальной плотности': 'Hub y Little Big Horn: sostenes de máxima densidad',
  'Hub — поддержка': 'Hub — soporte',
  'Anvil Hub, предплечье и сгибатель локтя': 'Anvil Hub, antebrazo y flexor del codo',
  'Hub — выносливость': 'Hub — resistencia',
  'Длинные холды Hub/блинов, гиря и ролик': 'Sostenes largos Hub/discos, kettlebell y rodillo',
  'IronMind Block — база': 'IronMind Block — base',
  'Country Crush и Blockbuster в базовом объёме': 'Country Crush y Blockbuster en volumen básico',
  'IronMind Block — тяжёлый': 'IronMind Block — pesado',
  'Pinch Block 80 и Blockbuster на плотный щипок': 'Pinch Block 80 y Blockbuster para una pinza compacta',
  'IronMind Block — поддержка': 'IronMind Block — soporte',
  'Блины, предплечье, сгибатель локтя и большой палец': 'Discos, antebrazo, flexor del codo y pulgar',
  'CoC — база': 'CoC — base',
  'CoC Trainer, предплечье и разгибатели без отказа': 'CoC Trainer, antebrazo y extensores sin fallo',
  'CoC — сила дробления': 'CoC — fuerza de cierre',
  'CoC Gripper на 3–5 повторов + брахиорадиалис': 'CoC Gripper a 3–5 repeticiones + braquiorradial',
  'CoC — тяжёлый': 'CoC — pesado',
  'CoC No.1.5/No.2 и Gripper: сила дробления': 'CoC No.1.5/No.2 y Gripper: fuerza de cierre',
  'CoC — поддержка': 'CoC — soporte',
  'CoC Trainer, предплечье и плечо без перегруза локтя': 'CoC Trainer, antebrazo y hombro sin sobrecargar el codo',
  'Silver Bullet — холд': 'Silver Bullet — hold',
  'Silver Bullet hold и CoC Gripper для плотности хвата': 'Silver Bullet hold y CoC Gripper para densidad de agarre',
  'Medley — поддержка (RT)': 'Medley — soporte (RT)',
  'Rolling Thunder и тяга в позиции стола': 'Rolling Thunder y tirón en posición de mesa',
  'Medley — щипок (Saxon)': 'Medley — pinza (Saxon)',
  'Saxon bar и удержание блинов': 'Saxon bar y sostén de discos',
  'Medley — дробление (CoC)': 'Medley — cierre (CoC)',
  'CoC Gripper, предплечье и разгибатели': 'CoC Gripper, antebrazo y extensores',
  'Hub и блины: щипок и большой палец': 'Hub y discos: pinza y pulgar',
  'Medley — база и кор': 'Medley — base y core',
  'Axle, тяга, молот и кор для общей базы': 'Axle, tirón, martillo y core para una base general',
  'Дом — хват-база': 'Casa — base de agarre',
  'Fat Gripz, фермер и предплечье без спецснарядов': 'Fat Gripz, farmer y antebrazo sin equipamiento especial',
  'Дом — поддержка': 'Casa — soporte',
  'Fat Gripz-сгибания, фермер, блины и предплечье': 'Curls con Fat Gripz, farmer, discos y antebrazo',
  'Дом — щипок': 'Casa — pinza',
  'Блины, палец, разгибатели и containment резинкой': 'Discos, pulgar, extensores y containment con banda elástica',
  'Rolling Thunder: база (4 нед)': 'Rolling Thunder: base (4 sem)',
  'RT — старт': 'RT — inicio',
  армлифтинг: 'levantamiento de brazo',
  новичок: 'principiante',
  сила: 'fuerza',
  '4 недели': '4 semanas',
  'Вход в Rolling Thunder: техника вращающейся ручки и база предплечья':
    'Entrada en Rolling Thunder: técnica de manija giratoria y base de antebrazo',
  'Rolling Thunder: силовой блок (8 нед)': 'Rolling Thunder: bloque de fuerza (8 sem)',
  'RT — сила': 'RT — fuerza',
  средний: 'intermedio',
  '8 недель': '8 semanas',
  'Тяжёлый RT + толстый гриф, техника и щипок как поддержка': 'RT pesado + barra gruesa, técnica y pinza como soporte',
  'Rolling Thunder: подводка к старту (6 нед)': 'Rolling Thunder: puesta a punto para competir (6 sem)',
  'RT — пик': 'RT — pico',
  продвинутый: 'avanzado',
  пик: 'pico',
  '6 недель': '6 semanas',
  '6-недельная подводка RT: объём, разгрузка и пиковая неделя':
    'Puesta a punto RT de 6 semanas: volumen, descarga y semana pico',
  'Дом/минимум: армлифтинг без спецснарядов (6 нед)': 'Casa/mínimo: armlifting sin equipamiento especial (6 sem)',
  'Домашний минимум': 'Mínimo en casa',
  дом: 'casa',
  минимум: 'mínimo',
  масса: 'volumen',
  'Только гантели и резинки: поддержка, щипок и предплечье без RT/Axle/CoC':
    'Solo mancuernas y bandas: soporte, pinza y antebrazo sin RT/Axle/CoC',
  'Rolling Thunder: выносливость (8 нед)': 'Rolling Thunder: resistencia (8 sem)',
  'RT — длинные подходы': 'RT — series largas',
  выносливость: 'resistencia',
  'Длинные подходы RT, ролик и containment для ёмкости хвата':
    'Series largas de RT, rodillo y containment para capacidad de agarre',
  'Apollon Axle: база (4 нед)': 'Apollon Axle: base (4 sem)',
  'Axle — старт': 'Axle — inicio',
  'Толстый гриф 2″: умеренные повторы, техника и база предплечья':
    'Barra gruesa de 2″: repeticiones moderadas, técnica y base de antebrazo',
  'Apollon Axle: силовой блок (8 нед)': 'Apollon Axle: bloque de fuerza (8 sem)',
  'Axle — сила': 'Axle — fuerza',
  'Тяжёлый Axle и fat bar + техника + щипок как вспомогательный объём':
    'Axle pesado y fat bar + técnica + pinza como volumen auxiliar',
  'Apollon Axle: подводка к старту (6 нед)': 'Apollon Axle: puesta a punto para competir (6 sem)',
  'Axle — пик': 'Axle — pico',
  '6-недельная подводка Axle: объём, разгрузка и пик': 'Puesta a punto Axle de 6 semanas: volumen, descarga y pico',
  'Apollon Axle: объём и щипок (6 нед)': 'Apollon Axle: volumen y pinza (6 sem)',
  'Axle — гипертрофия': 'Axle — hipertrofia',
  'Axle, техника и щипок: объём хвата и предплечья без перегруза':
    'Axle, técnica y pinza: volumen de agarre y antebrazo sin sobrecarga',
  'Щипок: Saxon и блины — база (4 нед)': 'Pinza: Saxon y discos — base (4 sem)',
  'Pinch — старт': 'Pinch — inicio',
  щипок: 'pinza',
  'База щипка: Saxon bar, удержание блинов, палец и разгибатели':
    'Base de pinza: Saxon bar, sostén de discos, pulgar y extensores',
  'Щипок: силовой блок (8 нед)': 'Pinza: bloque de fuerza (8 sem)',
  'Pinch — сила': 'Pinch — fuerza',
  'Тяжёлый Saxon + поддержка + Axle/техника без зашкала объёма щипка':
    'Saxon pesado + soporte + Axle/técnica sin exceder el volumen de pinza',
  'Щипок: подводка к старту (6 нед)': 'Pinza: puesta a punto para competir (6 sem)',
  'Pinch — пик': 'Pinch — pico',
  'Пик щипка: Saxon + блок 80 мм, разгрузка и пиковая неделя':
    'Pico de pinza: Saxon + bloque de 80 mm, descarga y semana pico',
  'IronMind Hub: база (4 нед)': 'IronMind Hub: base (4 sem)',
  'Hub — старт': 'Hub — inicio',
  'Hub-щипок с умеренными холдами, палец и предплечье': 'Pinza Hub con sostenes moderados, pulgar y antebrazo',
  'IronMind Hub: силовой блок (8 нед)': 'IronMind Hub: bloque de fuerza (8 sem)',
  'Hub — сила': 'Hub — fuerza',
  'Hub + Little Big Horn, поддержка и база хвата': 'Hub + Little Big Horn, soporte y base de agarre',
  'IronMind Hub: выносливость (6 нед, 2 дн)': 'IronMind Hub: resistencia (6 sem, 2 días)',
  'Hub — длинные холды': 'Hub — sostenes largos',
  '2 дня': '2 días',
  '2 дня в неделю: длинные холды Hub/блинов, гиря и ролик':
    '2 días por semana: sostenes largos Hub/discos, kettlebell y rodillo',
  'IronMind Block: база (6 нед)': 'IronMind Block: base (6 sem)',
  'Block — старт': 'Block — inicio',
  'Блочный щипок: Country Crush, Blockbuster и удержание блинов':
    'Pinza en bloque: Country Crush, Blockbuster y sostén de discos',
  'IronMind Block: силовой блок (8 нед)': 'IronMind Block: bloque de fuerza (8 sem)',
  'Block — сила': 'Block — fuerza',
  'Тяжёлый блок 80 мм + Blockbuster, поддержка и Axle-техника':
    'Bloque pesado de 80 mm + Blockbuster, soporte y técnica de Axle',
  'CoC: база дробления (4 нед)': 'CoC: base de cierre (4 sem)',
  'CoC — старт': 'CoC — inicio',
  дробление: 'cierre',
  'CoC Trainer и база предплечья: техника закрытия без отказа':
    'CoC Trainer y base de antebrazo: técnica de cierre sin fallo',
  'CoC: силовой блок (8 нед)': 'CoC: bloque de fuerza (8 sem)',
  'CoC Gripper + поддержка предплечья и щипок для баланса':
    'CoC Gripper + soporte de antebrazo y pinza para el equilibrio',
  'CoC: подводка к старту (6 нед)': 'CoC: puesta a punto para competir (6 sem)',
  'CoC — пик': 'CoC — pico',
  'Подводка CoC: тяжёлые закрытия, техника и разгрузка': 'Puesta a punto CoC: cierres pesados, técnica y descarga',
  'Silver Bullet: холд и дробление (6 нед)': 'Silver Bullet: hold y cierre (6 sem)',
  'Silver Bullet — специализация': 'Silver Bullet — especialización',
  'Silver Bullet hold как основной стимул, CoC Gripper и база':
    'Silver Bullet hold como estímulo principal, CoC Gripper y base',
  'Medley: RT + Axle + щипок + Hub + CoC (12 нед)': 'Medley: RT + Axle + pinza + Hub + CoC (12 sem)',
  'Комбинированная подготовка': 'Preparación combinada',
  комбинированная: 'combinada',
  '5 дней': '5 días',
  '12 недель': '12 semanas',
  '5 снарядных дней: RT, Saxon-щипок, CoC, Hub и общая база — подготовка к medley':
    '5 días de implementos: RT, pinza Saxon, CoC, Hub y base general — preparación para medley',
  'Официальный групповой скоринг Medley (Armlifting USA «Medley Scoring explained», 2026 Worlds): `scoreMedleyGroup`/`simulateMedleyOfficial` — больше снарядов всегда выше; 1/2/3 снаряда = 50/70/80; после 3 снарядов повторы на финальном добавляют до +20 (10 повторов = 100); если 3-й снаряд не сделал никто, лучший результат группы = 100 (сделавшие 2-й — 80–100 пропорционально повторам, только 1-й — 70); без повторов — базовая таблица. Упрощённой остаётся только симуляция попыток/веса `simulateMedley` (miss закрывает событие, сумма лучших кг) и шаблоны медли — они не официальный регламент. Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты). Worlds 2026: 60мм Axle (60с на завершение, без miss=eliminate) + SSE Anvil + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).':
    'Puntuación grupal oficial de Medley (Armlifting USA «Medley Scoring explained», 2026 Worlds): `scoreMedleyGroup`/`simulateMedleyOfficial` — más implementos siempre puntúa más; 1/2/3 implementos = 50/70/80; tras 3 implementos, las repeticiones en el final añaden hasta +20 (10 repeticiones = 100); si nadie completó el 3.er implemento, el mejor resultado del grupo = 100 (los que completaron el 2.º — 80–100 proporcional a las repeticiones, solo el 1.º — 70); sin repeticiones — tabla base. Solo quedan simplificados la simulación de intentos/peso `simulateMedley` (el fallo cierra el evento, suma de los mejores kg) y las plantillas de medley — no son el reglamento oficial. Super Series 2026: Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Grip Genie/IronMind Hub (Freestyle) DL; «all for max weight in one minute», fallo = terminado / no se puede bajar, sin paso mínimo (el anfitrión anuncia los límites). Worlds 2026: 60 mm Axle (60 s para completar, sin miss=eliminate) + SSE Anvil + Saxon 2"×5" medley (3 pines; un fallo en el superior no elimina — vuelta al pin anterior; 1 repetición en el 2.º pin > 100 repeticiones en el 1.º; puntos 50/70/80, los 3 → repeticiones hasta 100).',
  'Упрощённая модель приложения: 60мм Axle (60с на завершение; без miss=eliminate) + SSE Anvil max + Saxon 2"×5" medley (3 пина; промах на верхнем не выключает — возврат на предыдущий пин; 1 повтор на 2-м пине > 100 повторов на 1-м; очки 50/70/80, все 3 → повторы до 100).':
    'Modelo simplificado de la app: 60 mm Axle (60 s para completar; sin miss=eliminate) + SSE Anvil max + Saxon 2"×5" medley (3 pines; un fallo en el superior no elimina — vuelta al pin anterior; 1 repetición en el 2.º pin > 100 repeticiones en el 1.º; puntos 50/70/80, los 3 → repeticiones hasta 100).',
  'Упрощённая модель приложения (не официальный регламент): Rogue Axle DOH + Saxon 3"×4" + Grandfather Clock; 60с; в правилах Grandfather Clock ссылки на Arnold нет.':
    'Modelo simplificado de la app (no es el reglamento oficial): Rogue Axle DOH + Saxon 3"×4" + Grandfather Clock; 60 s; en las reglas de Grandfather Clock no hay referencias a Arnold.',
  'Упрощённая модель: официально Super Series 2026 Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Hub (Freestyle) DL; «all for max weight in one minute», промах = закончил / ниже нельзя, без минимального шага (хост объявляет лимиты).':
    'Modelo simplificado: oficialmente Super Series 2026 Stage 1 — 1.75" Raptor DL, 3"×4" Saxon Bar DL, Rogue Grandfather Clock DL; Stage 2 — 2" Country Crush DL, Two Hand DOH Blue Fat Gripz DL, Hub (Freestyle) DL; «all for max weight in one minute», fallo = terminado / no se puede bajar, sin paso mínimo (el anfitrión anuncia los límites).',
  'Классика (RT + Saxon + Hub)': 'Clásica (RT + Saxon + Hub)',
  'Базовая тройка USA: support → pinch → hub. Hub — удержание на время. Упрощённая модель приложения.':
    'Trío base USA: support → pinch → hub. Hub — sostén por tiempo. Modelo simplificado de la app.',
  'Нет результатов — очков нет (официальная модель Armlifting USA Medley Scoring).':
    'Sin resultados — sin puntos (modelo oficial de Armlifting USA Medley Scoring).',
  '3 снаряда сделаны: 1/2/3 = 50/70/80, повторы на 3-м добавляют до +20 (10 повторов = 100)':
    '3 implementos completados: 1/2/3 = 50/70/80, las repeticiones en el 3.º añaden hasta +20 (10 repeticiones = 100)',
  '3-й снаряд не сделал никто: 2-й — 80–100 пропорционально лучшим повторам, только 1-й — 70':
    'Nadie completó el 3.er implemento: 2.º — 80–100 proporcional a las mejores repeticiones, solo el 1.º — 70',
  '2-й снаряд не сделал никто: 1-й — 80–100 пропорционально лучшим повторам (расширение модели; в документе только случай без 3-го снаряда)':
    'Nadie completó el 2.º implemento: 1.º — 80–100 proporcional a las mejores repeticiones (extensión del modelo; el documento solo describe el caso sin el 3.er implemento)',
  'ни одного снаряда не выполнено — 0 очков (в документе не описано)':
    'ningún implemento completado — 0 puntos (no descrito en el documento)',
  'Повторов на финальном снаряде нет — бонус +20 не начислен, действует базовая таблица.':
    'Sin repeticiones en el implemento final — bono +20 no otorgado, rige la tabla base.',
  'Официальная модель Armlifting USA Medley Scoring (2026 Worlds Google Doc): {0}; лучший результат группы — {1}{2}.{3}':
    'Modelo oficial de Armlifting USA Medley Scoring (2026 Worlds Google Doc): {0}; mejor resultado del grupo — {1}{2}.{3}',
  'Медли не найден.': 'Medley no encontrado.',
  '{0}: лучшие {1} = {2} ({3}, {4}с на выход).': '{0}: mejores {1} = {2} ({3}, {4} s para completar).',
  'Правило прогрессии нагрузки (Silbernagel, как в BB pain-monitor): ≤5/10 во время и <5 на следующее утро; это не диагноз и не лечение — при стойкой боли 2–3 нед к врачу':
    'Regla de progresión de carga (Silbernagel, como en BB pain-monitor): ≤5/10 durante y <5 a la mañana siguiente; esto no es diagnóstico ni tratamiento — con dolor persistente 2–3 sem al médico',
  'Данных боли нет — правило не применено; заполнить боль до/во время/на утро (0–10).':
    'Sin datos de dolor — regla no aplicada; rellenar dolor antes/durante/a la mañana siguiente (0–10).',
  'painScale {0} некорректен — используется шкала 0–10.': 'painScale {0} es incorrecto — se usa la escala 0–10.',
  'шкала {0} приведена к 0–10 (пороги BB/Silbernagel заданы в 0–10).':
    'escala {0} normalizada a 0–10 (los umbrales BB/Silbernagel están definidos en 0–10).',
  'Заполнить боль до/во время/на утро (0–10) — без замера правило не применяется.':
    'Rellenar dolor antes/durante/a la mañana siguiente (0–10) — sin medición la regla no se aplica.',
  'Данных боли нет: до/во время/на утро не заполнены — вердикт не выдумывается.':
    'Sin datos de dolor: antes/durante/a la mañana siguiente no rellenados — no se inventa veredicto.',
  'боль до тренировки: {0}/10': 'dolor antes del entrenamiento: {0}/10',
  'боль во время: {0}/10': 'dolor durante: {0}/10',
  'боль на следующее утро: {0}/10': 'dolor a la mañana siguiente: {0}/10',
  'День отдыха — тренировки сегодня нет. {0}': 'Día de descanso — hoy no hay entrenamiento. {0}',
  'день отдыха — тренировка сегодня не планируется': 'día de descanso — hoy no se planifica entrenamiento',
  'ночная боль': 'dolor nocturno',
  'резкая боль': 'dolor agudo',
  'Стоп-нагрузка: убрать провоцирующее движение, оставить безболевые варианты; стойкая/ночная/резкая боль — к врачу (это не диагноз).':
    'Alto de carga: quitar el movimiento provocador, dejar opciones sin dolor; dolor persistente/nocturno/agudo — al médico (esto no es un diagnóstico).',
  'Стоп-нагрузка: убрать провоцирующее движение, оставить безболевые варианты; ночная/резкая/стойкая боль — к врачу.':
    'Alto de carga: quitar el movimiento provocador, dejar opciones sin dolor; dolor nocturno/agudo/persistente — al médico.',
  '{0} — красный флаг BB (стоп-нагрузка, не «терпеть»).': '{0} — bandera roja BB (alto de carga, no «aguantar»).',
  'Снизить объём/амплитуду/темп до боли ≤3/10, без отказа; перепроверка 3–7 дней; при боли >2 нед — врач.':
    'Reducir volumen/amplitud/tempo hasta dolor ≤3/10, sin fallo; recontrol 3–7 días; con dolor >2 sem — al médico.',
  'Снизить объём/амплитуду/темп до боли ≤3/10, без отказа; перепроверка 3–7 дней; при стойкой боли — врач.':
    'Reducir volumen/amplitud/tempo hasta dolor ≤3/10, sin fallo; recontrol 3–7 días; con dolor persistente — al médico.',
  'боль во время {0}/10 > {1} — красный BB (снизить нагрузку до боли ≤3/10).':
    'dolor durante {0}/10 > {1} — rojo BB (reducir carga hasta dolor ≤3/10).',
  'Утро не восстанавливается: срезать объём и вес, сон/питание; перепроверка 3–7 дней.':
    'La mañana no recupera: recortar volumen y peso, sueño/nutrición; recontrol 3–7 días.',
  'боль на утро {0}/10 ≥ {1} — красный BB (утро должно быть <5).':
    'dolor por la mañana {0}/10 ≥ {1} — rojo BB (la mañana debe ser <5).',
  'Боль до тренировки ≥5/10: как утро ≥5 в правиле BB — срезать объём и вес; перепроверка 3–7 дней.':
    'Dolor antes del entrenamiento ≥5/10: como mañana ≥5 en la regla BB — recortar volumen y peso; recontrol 3–7 días.',
  'Боль до тренировки ≥5/10 трактуется как утренний замер (24ч): срезать объём и вес; перепроверка 3–7 дней.':
    'Dolor antes del entrenamiento ≥5/10 se trata como medición matinal (24 h): recortar volumen y peso; recontrol 3–7 días.',
  'боль до тренировки {0}/10 ≥ {1} — трактуется по правилу утра BB (<5).':
    'dolor antes del entrenamiento {0}/10 ≥ {1} — se trata según la regla matinal BB (<5).',
  'Удержать объём и вес 3–7 дней (не повышать), замерить боль во время и на утро; затем перепроверка по правилу.':
    'Mantener volumen y peso 3–7 días (no aumentar), medir dolor durante y a la mañana; luego recontrol según la regla.',
  'Удержать объём и вес 3–7 дней (не повышать), затем перепроверка по правилу; боль на утро <5 — условие прогрессии.':
    'Mantener volumen y peso 3–7 días (no aumentar), luego recontrol según la regla; dolor por la mañana <5 — condición de progresión.',
  '«во время» не замерено — правило неполное (жёлтый BB).': '«durante» no medido — regla incompleta (amarillo BB).',
  'утро не замерено — зелёный по BB (днём ≤5), перепроверить утром.':
    'mañana no medida — verde por BB (de día ≤5), recontrolar por la mañana.',
  'Можно по плану: прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение.':
    'Se puede según el plan: progresión +1 serie o +2.5% con mañana tranquila; dolor >5 de día o ≥5 por la mañana — alto a la subida.',
  'Нагрузку можно: прогрессия +1 подход или +2.5% при спокойном утре; боль >5 днём или ≥5 утром — стоп-повышение.':
    'Carga permitida: progresión +1 serie o +2.5% con mañana tranquila; dolor >5 de día o ≥5 por la mañana — alto a la subida.',
  'во время {0}/10 ≤ {1} и утро {2} — зелёный BB.': 'durante {0}/10 ≤ {1} y mañana {2} — verde BB.',
  норма: 'normal',
  осторожно: 'precaución',
  разгрузка: 'descarga',
  'стоп-нагрузка': 'alto de carga',
  'нет данных': 'sin datos',
  'Боль-мониторинг ARM [{0}]: {1}{2}': 'Monitorización de dolor ARM [{0}]: {1}{2}',
  Безопасность: 'Seguridad',
  Восстановление: 'Recuperación',
  'Объём и нагрузка': 'Volumen y carga',
  'Техника и подходы': 'Técnica y series',
  'План и допуск': 'Plan y autorización',
  Данные: 'Datos',
  СТОП: 'STOP',
  ВНИМАНИЕ: 'ATENCIÓN',
  ИНФО: 'INFO',
  'Нет плана ARM{0} — соберите мезоцикл в Арм-конструкторе: появятся оценка плана, объём/сухожилия и подсказки по слабым точкам.':
    'Sin plan ARM{0} — monta un mesociclo en el Arm Builder: aparecerán la evaluación del plan, volumen/tendones y pistas de puntos débiles.',
  'План ARM: {0}/100 — {1}. {2}': 'Plan ARM: {0}/100 — {1}. {2}',
  'Не удалось оценить план ARM (битый формат) — пересоберите план в Арм-конструкторе.':
    'No se pudo evaluar el plan ARM (formato roto) — vuelve a montar el plan en el Arm Builder.',
  'Факт тяжелее плана — вес не повышать, добавить запас RIR.':
    'Lo real es más pesado que el plan — no subir el peso, añadir reserva de RIR.',
  '«План ↔ факт»: факт тяжелее плана {0} поз.{1}. {2}{3}':
    '«Plan ↔ real»: lo real es más pesado que el plan {0} pos.{1}. {2}{3}',
  'Не все плановые сеты выполнены — добрать объём, проверить восстановление.':
    'No todas las series planificadas se completaron — completar volumen, revisar recuperación.',
  '«План ↔ факт»: недобор сетов {0} поз.{1} (недобрано {2}). {3}{4}':
    '«Plan ↔ real»: déficit de series {0} pos.{1} (faltan {2}). {3}{4}',
  'Нет строк «план ↔ факт» — заполните дневник тренировок (подходы/повторы/RIR): появятся подсказки по недоборам, тяжести и технике.':
    'No hay filas «plan ↔ real» — rellena el diario de entrenamiento (series/reps/RIR): aparecerán pistas sobre déficits, pesadez y técnica.',
  'Нет факта дневника по упражнениям плана ({0} поз.) — заполните дневник тренировок (подходы/повторы/RIR): появятся подсказки «план ↔ факт».{1}':
    'No hay real del diario para ejercicios del plan ({0} pos.) — rellena el diario de entrenamiento (series/reps/RIR): aparecerán pistas «plan ↔ real».{1}',
  'Остановить нагрузку и проверить симптомы.': 'Detener la carga y comprobar síntomas.',
  'Готовность красная: {0}{1}': 'Preparación roja: {0}{1}',
  'Сохранить осторожный объём без накрутки.': 'Mantener volumen cauteloso sin forzar.',
  'Готовность жёлтая: {0}{1}': 'Preparación amarilla: {0}{1}',
  'Нет сигналов готовности (сон/HRV/боль/sRPE) — заполните чек-ин или дневник: появится статус red/yellow/green и приоритет восстановления.':
    'Sin señales de preparación (sueño/HRV/dolor/sRPE) — rellena el check-in o el diario: aparecerá el estado red/yellow/green y la prioridad de recuperación.',
  'ACWR не рассчитан — заполните дневник sRPE: появится зона ok/caution/danger и подсказка по наращиванию объёма.':
    'ACWR no calculado — rellena el diario sRPE: aparecerá la zona ok/caution/danger y la pista para subir volumen.',
  'ACWR {0} — danger (arm-acwr): срезать скачок нагрузки, объём не наращивать, проверить восстановление.':
    'ACWR {0} — danger (arm-acwr): recortar el salto de carga, no subir volumen, revisar recuperación.',
  'ACWR {0} — caution (arm-acwr): объём не наращивать, проверить восстановление.':
    'ACWR {0} — caution (arm-acwr): no subir volumen, revisar recuperación.',
  'Боль-монитор (stop): {0}{1}': 'Monitor de dolor (stop): {0}{1}',
  'Боль-монитор (deload): {0}{1}': 'Monitor de dolor (deload): {0}{1}',
  'Боль-монитор (caution): {0}{1}': 'Monitor de dolor (caution): {0}{1}',
  'Боль-монитор не заполнен — укажите боль до/во время/на утро: появится вердикт правила нагрузки (не диагноз).':
    'Monitor de dolor sin rellenar — indica dolor antes/durante/a la mañana: aparecerá el veredicto de la regla de carga (no diagnóstico).',
  'Профиль WAF не заполнен (возраст/вес/пол) — заполните профиль: появятся заметки по возрастной группе, категории и мульти-зачёту.':
    'Perfil WAF sin rellenar (edad/peso/sexo) — rellena el perfil: aparecerán notas sobre grupo de edad, categoría y puntuación múltiple.',
  'Сигналы в норме — критичных рекомендаций нет; продолжайте по плану и следите за дневником.':
    'Señales normales — sin recomendaciones críticas; sigue el plan y vigila el diario.',
  'Сигналы в норме — критичных рекомендаций нет.': 'Señales normales — sin recomendaciones críticas.',
  'Данные: план/дневник/готовность/ACWR/боль/WAF проверены.':
    'Datos: plan/diario/preparación/ACWR/dolor/WAF comprobados.',
  'Рекомендаций ARM нет — данных для разбора не найдено.':
    'Sin recomendaciones ARM — no se encontraron datos para analizar.',
  'Рекомендаций ARM: {0} · stop {1} · warn {2} · info {3}.':
    'Recomendaciones ARM: {0} · stop {1} · warn {2} · info {3}.',
  план: 'plan',
  варианты: 'variantes',
  заметки: 'notas',
  'чек-ины': 'check-ins',
  'решения по боли': 'decisiones de dolor',
  'профиль силы': 'perfil de fuerza',
  'Ключ {0} пропущен: некорректный JSON.': 'Clave {0} omitida: JSON incorrecto.',
  'Ключ {0} пропущен: ожидался объект плана с weeks[].':
    'Clave {0} omitida: se esperaba un objeto de plan con weeks[].',
  'Ключ {0} пропущен: ожидался массив.': 'Clave {0} omitida: se esperaba un array.',
  'Вариант плана без id пропущен.': 'Variante de plan sin id omitida.',
  'Заметка к упражнению пропущена: некорректная структура.': 'Nota de ejercicio omitida: estructura incorrecta.',
  'Заметка к упражнению без id пропущена.': 'Nota de ejercicio sin id omitida.',
  'Чек-ин пропущен: ожидался объект.': 'Check-in omitido: se esperaba un objeto.',
  'Чек-ин пропущен: нет id/week/dateIso.': 'Check-in omitido: falta id/week/dateIso.',
  'Решение по боли пропущено: ожидался объект.': 'Decisión de dolor omitida: se esperaba un objeto.',
  'Решение по боли пропущено: нет id/week/dateIso/action.': 'Decisión de dolor omitida: falta id/week/dateIso/action.',
  'Запись профиля силы пропущена: невалидные поля.': 'Registro de perfil de fuerza omitido: campos no válidos.',
  'Вид «{0}»: дублей одной недели после слияния — оставлен самый свежий (убрано {1}).':
    'Tipo «{0}»: duplicados de una semana tras la fusión — se dejó el más reciente (eliminado {1}).',
  'Storage недоступен — слияние невозможно.': 'Storage no disponible — fusión imposible.',
  'Вид «{0}»: лимит хранения {1} — при слиянии отброшено старых записей: {2}.':
    'Tipo «{0}»: límite de almacenamiento {1} — al fusionar se descartaron registros antiguos: {2}.',
  'Health-виды (заметки, чек-ины, решения по боли, профиль силы) не сливались: нужно явное согласие ARM на health-данные.':
    'Los tipos de salud (notas, check-ins, decisiones de dolor, perfil de fuerza) no se fusionaron: se requiere consentimiento explícito de ARM para datos de salud.',
  'В бэкапе нет ARM-сущностей для слияния (план/варианты/заметки/чек-ины/боль/профиль силы).':
    'En la copia de seguridad no hay entidades ARM para fusionar (plan/variantes/notas/check-ins/dolor/perfil de fuerza).',
  'writeArmVariantStore вернул false': 'writeArmVariantStore devolvió false',
  'Ошибка записи при слиянии: {0}. Изменения откачены.': 'Error de escritura al fusionar: {0}. Cambios revertidos.',
  'Ошибка записи при слиянии: {0}. Откат выполнен неполностью (ключи: {1}).':
    'Error de escritura al fusionar: {0}. Reversión incompleta (claves: {1}).',
  'неизвестная ошибка': 'error desconocido',
  'Слияние не выполнено: {0}': 'Fusión no realizada: {0}',
  'изменений нет': 'sin cambios',
  применено: 'aplicado',
  'предпросмотр (Storage не изменён)': 'vista previa (Storage sin cambios)',
  ', предупреждений {0}': ', avisos {0}',
  'Слияние по сущностям: записей {0}, конфликтов {1}; изменено: {2}; {3}{4}.':
    'Fusión por entidades: registros {0}, conflictos {1}; cambiado: {2}; {3}{4}.',
  'Изометрия 3×3 с': 'Isometría 3×3 s',
  '3 подхода по 3 с · максимальная сила и RFD': '3 series de 3 s · fuerza máxima y RFD',
  'Изометрия 3×20 с': 'Isometría 3×20 s',
  '3×20 с · выносливость хвата и удержание': '3×20 s · resistencia de agarre y sostén',
  Пронация: 'Pronación',
  'Боковое давление (Side pressure)': 'Presión lateral (Side pressure)',
  'Тяга на себя (Back pressure)': 'Tirón hacia ti (Back pressure)',
  'Hammer (молот)': 'Hammer (martillo)',
  'наблюдение/практика, не норматив': 'observación/práctica, no normativo',
  'n=9 vs 9, элитные vs силовые: выше момент в 3×3 с и 3×20 с, RFD выше только в 3×3 с, сильнее падение оксигенации в 3×20 с — не популяционная норма':
    'n=9 vs 9, élite vs fuerza: mayor momento en 3×3 s y 3×20 s, RFD mayor solo en 3×3 s, mayor caída de oxigenación en 3×20 s — no es una norma poblacional',
  'n=17, поперечное; не норматив': 'n=17, transversal; no normativo',
  'наблюдение/практика; без популяционных норм; не диагноз; L/R-асимметрия — ориентир для наблюдения, не медицинский порог':
    'observación/práctica; sin normas poblacionales; no es diagnóstico; la asimetría L/R es una referencia de observación, no un umbral médico',
  Левая: 'Izquierda',
  Правая: 'Derecha',
  'Пропущено некорректных записей: {0}.': 'Registros incorrectos omitidos: {0}.',
  'Записей профиля силы нет — сохраните первый тест.': 'Sin registros de perfil de fuerza — guarda el primer test.',
  'Недостаточно пары L/R одного протокола для расчёта асимметрии.':
    'No hay suficientes pares L/R del mismo protocolo para calcular la asimetría.',
  'Асимметрия L/R {0}% — наблюдение, не диагноз/не норматив.':
    'Asimetría L/R {0}% — observación, no diagnóstico/no normativo.',
  'Асимметрия L/R {0}% — наблюдение.': 'Asimetría L/R {0}% — observación.',
  'Хват «{0}»: асимметрия L/R {1}% — наблюдение, не диагноз/не норматив.':
    'Agarre «{0}»: asimetría L/R {1}% — observación, no diagnóstico/no normativo.',
  '{0} · {1}{2}: {3} кг / цель {4} кг ({5}{6}%)': '{0} · {1}{2}: {3} kg / objetivo {4} kg ({5}{6}%)',
  '{0} · {1}{2}: нет данных (цель {3} кг)': '{0} · {1}{2}: sin datos (objetivo {3} kg)',
  Дата: 'Fecha',
  Протокол: 'Protocolo',
  Хват: 'Agarre',
  Сторона: 'Lado',
  'Вес, кг': 'Peso, kg',
  'RFD, кг/с': 'RFD, kg/s',
  'Удержание, с': 'Sostén, s',
  'Вес тела, кг': 'Peso corporal, kg',
  Заметка: 'Nota',
  тяжёлая: 'pesada',
  'статика-lock': 'estática-lock',
  'пульсы (сухожилие)': 'pulsos (tendón)',
  изоляция: 'aislamiento',
  'стол-ремень': 'mesa-correa',
  'памп/кровоток': 'pump/flujo',
  'Антагонист: разгибатели 2×15–20 (tennis elbow)': 'Antagonista: extensores 2×15–20 (codo de tenista)',
  'Антагонист: разгибатели 2×15 (баланс flex/ext)': 'Antagonista: extensores 2×15 (equilibrio flex/ext)',
  'Антагонист: супинация лёгкая 2×12 (баланс ротации)': 'Antagonista: supinación ligera 2×12 (equilibrio de rotación)',
  'Антагонист: пронация-пульсы 2×15 (баланс ротации)': 'Antagonista: pulsos de pronación 2×15 (equilibrio de rotación)',
  'Антагонист: наружная ротация 2×15 (манжета)': 'Antagonista: rotación externa 2×15 (manguito)',
  'Якорь: антиротация уже в пуле — держать корпус квадрат':
    'Anclaje: anti rotación ya en el pool — mantener el torso cuadrado',
  'Антагонист: экстензоры-раскрытия 2×20–25 (перегруз сгибателей)':
    'Antagonista: aperturas de extensores 2×20–25 (sobrecarga de flexores)',
  'Реакция на Go (партнёр/таймер)': 'Reacción al Go (compañero/temporizador)',
  '5× старт, не в отказ': '5× inicio, sin llegar al fallo',
  'Удержания в ремне 10с (своя слабая фаза)': 'Sostenes de 10s con correa (tu fase débil)',
  '10×10с, отдых 60–90с': '10×10s, descanso 60–90s',
  'Короткие схватки 10–15с (сброс хвата между)': 'Combates cortos 10–15s (soltar agarre entre)',
  '3–5 раундов, не в отказ': '3–5 rondas, sin llegar al fallo',
  'Н2: объём +1 сет @65–70%': 'S2: volumen +1 serie @65–70%',
  'Н3: делод −1 сет, изометрия': 'S3: descarga −1 serie, isometría',
  'Н1: техника 8–12 @60–65%': 'S1: técnica 8–12 @60–65%',
  'strength-side: статика ремнём 3×6, без 5×5 (humerus)': 'strength-side: estática con correa 3×6, sin 5×5 (humerus)',
  'tendon: пульсы/high-rep 2 сета, RIR≥3, −5п.п.': 'tendon: pulsos/high-rep 2 series, RIR≥3, −5 p.p.',
  'beginner: RIR≥3, −5п.п.': 'beginner: RIR≥3, −5 p.p.',
  '50+: −1 сет, RIR+1': '50+: −1 serie, RIR+1',
  '+ {0} (профилактика)': '+ {0} (prevención)',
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
  '⛔ broken arm position — стоп: тяжёлый стол сегодня запрещён (сбоит: {0})':
    '⛔ broken arm position — alto: mesa pesada prohibida hoy (fallan: {0})',
  'дожим на максимуме в проигрыше — торсия пиковая (сдайся/уйди в ремень, не держи на кости)':
    'cierre de press al máximo en derrota — torsión pico (rinde/ve a la correa, no aguantes sobre el hueso)',
  'локоть ~{0}° <90° под нагрузкой — острый угол + торсия': 'codo ~{0}° <90° bajo carga — ángulo agudo + torsión',
  'усталость + борьба до конца — моторика плывёт, риск позы':
    'fatiga + lucha hasta el final — la motricidad se va, riesgo de postura',
  'ось разбита — момент уходит в кость, а не в мышцы': 'eje roto — el momento va al hueso, no a los músculos',
  'пресс на разбитой оси — запрещён (только по оси + tendon≤18)':
    'press con eje roto — prohibido (solo sobre el eje + tendon≤18)',
  'Teen 14–17: риск не shaft, а medial epicondyle — без отказов и без максимумов в проигрыше.':
    'Teen 14–17: el riesgo no es el shaft sino el medial epicondyle — sin fallos y sin máximos en derrota.',
  'Опасной динамики нет.{0}': 'Sin dinámica peligrosa.{0}',
  'wristFlex: нет замера — 3с изометрия сгибания кисти в ремне.':
    'wristFlex: sin medición — isometría de flexión de muñeca 3 s con correa.',
  'pron: нет замера — 3с пронация в ремне.': 'pron: sin medición — pronación 3 s con correa.',
  'rising: нет замера — 3с подъём костяшек в ремне.': 'rising: sin medición — elevación de nudillos 3 s con correa.',
  'pinHold: нет замера — удержание в слабом углу до отказа.':
    'pinHold: sin medición — sostén en el ángulo débil hasta el fallo.',
  'Усталость {0}% (раунд1 {1}с → раунд3 {2}с): выносливость поздних раундов — статика 10–20с + TUT.':
    'Fatiga {0}% (ronda 1 {1} s → ronda 3 {2} s): resistencia de rondas tardías — estática 10–20 s + TUT.',
  'Силы стола нет — замерь 4 точки: wristFlex/pron/rising (кг, 3с) + pinHold (с). Референс: isokinetic 60°/s сила, 180°/s мощность.':
    'Sin fuerza de mesa — mide 4 puntos: wristFlex/pron/rising (kg, 3s) + pinHold (s). Referencia: isokinetic 60°/s fuerza, 180°/s potencia.',
  'сгибание кисти': 'flexión de muñeca',
  пронация: 'pronación',
  райзинг: 'rising',
  'Заполнено {0}/4. Слабое звено стола: {1}.': 'Completado {0}/4. Eslabón débil de la mesa: {1}.',
  'Усталость к 3-му раунду: {0}%.': 'Fatiga a la 3.ª ronda: {0}%.',
  'Добрать замеров: {0}.': 'Faltan mediciones: {0}.',
  'Заполнено {0}/4 (только pinHold {1}с). Добавь кг-замеры трёх векторов.':
    'Completado {0}/4 (solo pinHold {1}s). Añade mediciones en kg de los tres vectores.',
  'Версия RT неизвестна — на рекордных весах вращение версий V1/V2 гуляет (замер тренировочный)':
    'Versión de RT desconocida — con pesos récord el giro de las versiones V1/V2 varía (medición de entrenamiento)',
  'RT {0} — на рекордах крутится иначе, чем V3 (замер тренировочный)':
    'RT {0} — en récords gira distinto que V3 (medición de entrenamiento)',
  'Диски не калиброваны — вес спорный (AUSA: калиброванные или взвешенные)':
    'Discos sin calibrar — el peso es discutible (AUSA: calibrados o pesados)',
  'Поправка дисков {0}{1} кг — вес скорректирован, замер тренировочный':
    'Corrección de discos {0}{1} kg — peso ajustado, medición de entrenamiento',
  'Жидкий мел — запрещён IronMind, замер тренировочный':
    'Magnesio líquido — prohibido por IronMind, medición de entrenamiento',
  'Холодный зал/снаряд — хват плывёт раньше силы': 'Gimnasio/implemento frío — el agarre flota antes que la fuerza',
  'Диаметр {0} мм ≠ канон RT {1} мм — сравнивать %WR нельзя':
    'Diámetro {0} mm ≠ canon RT {1} mm — no se puede comparar %WR',
  'Условия чистые — замер идёт в зачёт': 'Condiciones limpias — la medición cuenta',
  'Замер тренировочный: {0}': 'Medición de entrenamiento: {0}',
  'Мёртвые точки — баланс': 'Puntos muertos — equilibrio',
  'Асимметрия {0}% ≥12%': 'Asimetría {0}% ≥12%',
  'Асимметрия ≥12% — критично (cap 49)': 'Asimetría ≥12% — crítico (cap 49)',
  'Асимметрия {0}% ≥7%': 'Asimetría {0}% ≥7%',
  'Асимметрия {0}% — норма': 'Asimetría {0}% — normal',
  'Side {0} >6 ранние нед': 'Side {0} >6 sem tempranas',
  'Side {0} — в допуске': 'Side {0} — dentro del margen',
  'Side: план не подключён — humerus-объём не оценен': 'Side: plan no conectado — volumen humerus no evaluado',
  'Кондиционирование сухожилий {0} >22': 'Acondicionamiento de tendones {0} >22',
  'Кондиционирование сухожилий {0} >{1}': 'Acondicionamiento de tendones {0} >{1}',
  'Кондиционирование сухожилий {0}/{1} — в допуске': 'Acondicionamiento de tendones {0}/{1} — dentro del margen',
  'Tendon {0} >12 для beginner (лимит новичка 12)': 'Tendon {0} >12 para beginner (límite de principiante 12)',
  'Tendon: план не подключён — недельная нагрузка не оценена': 'Tendon: plan no conectado — carga semanal no evaluada',
  Отлично: 'Excelente',
  'Есть лимитер': 'Hay limitador',
  Критично: 'Crítico',
  'Новичок: первые 3 месяца только 70% техника, без борьбы в полную силу.':
    'Principiante: los primeros 3 meses solo 70% técnica, sin lucha a pleno esfuerzo.',
  '100% спарринг запрещён в deload.': '100% sparring prohibido en deload.',
  '100% спарринг запрещён в пиковую неделю.': '100% sparring prohibido en semana pico.',
  'Tendon {0} >18 — только 70% техника.': 'Tendon {0} >18 — solo 70% técnica.',
  '100% уже был на неделе — второй только 70%.': '100% ya fue esta semana — el segundo solo 70%.',
  'Накопление + tendon>14 — снизить до 90%.': 'Acumulación + tendon>14 — reducir a 90%.',
  '90% в deload/пик — снизить до 70%.': '90% en deload/pico — reducir a 70%.',
  'Партнёр {0}{1} кг — вне ±5 кг, только 70%.': 'Compañero {0}{1} kg — fuera de ±5 kg, solo 70%.',
  'тяга на себя': 'tirón hacia ti',
  бок: 'lateral',
  'Векторов нет — оцени rising/pron/back/side 0–10 в трёх точках: старт/середина/пин.':
    'Sin vectores — evalúa rising/pron/back/side 0–10 en tres puntos: inicio/medio/pin.',
  'Слабый вектор: {0} (среднее {1}/10).': 'Vector débil: {0} (media {1}/10).',
  'Слабый вектор не выделяется.': 'No destaca ningún vector débil.',
  'Просадки старт→пин: {0}.': 'Caídas inicio→pin: {0}.',
  'Просадок старт→пин ≥2 нет.': 'No hay caídas inicio→pin ≥2.',
  'Потеря containment: rising+pron сыплются парой — чинить пальцы/cup первым.':
    'Pérdida de containment: rising+pron caen en pareja — corregir dedos/cup primero.',
  'Упражнение не найдено в каталоге.': 'Ejercicio no encontrado en el catálogo.',
  'Плато/застой ({0} нед): предложена замена {1} → {2} (та же группа/мышца, SFR-эвристика).':
    'Estancamiento/meseta ({0} sem): se propone sustitución {1} → {2} (mismo grupo/músculo, heurística SFR).',
  'Подходящей замены в каталоге нет — снизьте нагрузку/объём или смените вариант вручную.':
    'No hay sustitución adecuada en el catálogo — baja la carga/volumen o cambia la variante manualmente.',
  'Кондиционирование сухожилий {0} > лимита {1} (эвристика уровня) — спортивные сеты не считаются в лимит.':
    'Acondicionamiento de tendones {0} > límite {1} (heurística de nivel) — las series deportivas no cuentan para el límite.',
  'Сухожилия: кондиционирование {0}/{1} (эвристика), спортивная работа {2} — без валидированного капа.':
    'Tendones: acondicionamiento {0}/{1} (heurística), trabajo deportivo {2} — sin tope validado.',
  'ACWR {0} — факт': 'ACWR {0} — real',
  'Tendon ACWR {0} — факт': 'Tendon ACWR {0} — real',
  'Table {0}% — факт': 'Table {0}% — real',
  'нет данных (нужен дневник sRPE ≥2 сесс.)': 'sin datos (hace falta diario sRPE ≥2 ses.)',
  'элемент каталога не объект': 'elemento de catálogo no es un objeto',
  'дублирующийся id: {0}': 'id duplicado: {0}',
  'Вариант · нед {0}': 'Variante · sem {0}',
};

export default DICT;
