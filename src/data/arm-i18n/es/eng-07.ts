/** ARM ES словарь — партиция eng-07. Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'Нет сгонки: вес уже в категории или некорректные данные.':
    'Sin corte de peso: el peso ya está en la categoría o los datos no son válidos.',
  'Сгонка не рассчитана: нет срока сгонки — дата старта не задана.':
    'Corte de peso no calculado: no hay plazo de corte — la fecha de competición no está indicada.',
  'Темп {0}%/нед выше цели {1}% — риск силы, добавить ккал.':
    'Ritmo {0} %/semana por encima del objetivo {1} % — riesgo para la fuerza, añadir kcal.',
  'Темп {0}%/нед ниже цели — не успеете, начать раньше.':
    'Ritmo {0} %/semana por debajo del objetivo — no llegarás a tiempo, empieza antes.',
  'Сгонка {0} кг за {1} нед (−{2} кг/нед, {3}%/нед) — в плане.':
    'Corte de peso {0} kg en {1} semanas (−{2} kg/semana, {3} %/semana) — en el plan.',
  'Присед со штангой (якорь)': 'Sentadilla con barra (ancla)',
  'Становая (якорь)': 'Peso muerto (ancla)',
  'Фермерская прогулка (якорь)': 'Paseo del granjero (ancla)',
  '30-40м': '30-40 m',
  'Приложение не даёт протоколов water loading, sodium loading/restriction, сауны и диуретиков. Любые манипуляции водой/натрием — только под наблюдением врача/диетолога (квалифицированного спортивного диетолога); для армрестлинга их польза не доказана (ARM-специфичных РКИ нет).':
    'La app no ofrece protocolos de water loading, sodium loading/restriction, sauna ni diuréticos. Cualquier manipulación de agua/sodio es solo bajo supervisión de médico/dietista (dietista deportivo cualificado); en el pulso de brazos su beneficio no está demostrado (no hay ECA específicos de ARM).',
  'Helms 2014 (контест-подготовка; не ARM-специфичный источник)':
    'Helms 2014 (preparación para competición; fuente no específica de ARM)',
  'Общая ссылка-предупреждение из дисклеймера; ARM-специфичных РКИ по манипуляциям водой/натрием нет, протоколы из источника не выводятся.':
    'Referencia general de advertencia del descargo; no hay ECA específicos de ARM sobre manipulación de agua/sodio, los protocolos no se derivan de la fuente.',
  'Приложение не даёт протоколов воды/натрия/сауны/диуретиков; манипуляции — только под наблюдением врача/квалифицированного спортивного диетолога.':
    'La app no ofrece protocolos de agua/sodio/sauna/diuréticos; las manipulaciones son solo bajo supervisión de médico/dietista deportivo cualificado.',
  'Общая ссылка-предупреждение из дисклеймера; конкретные протоколы воды/электролитов не переносятся.':
    'Referencia general de advertencia del descargo; no se trasladan protocolos concretos de agua/electrolitos.',
  'Общая практика «пить как обычно/по жажде, небольшими порциями»; персональные схемы — не в приложении.':
    'Práctica general «beber como siempre/según la sed, en pequeños sorbos»; los esquemas personales no están en la app.',
  'Темп >1.5% массы тела/нед — чрезмерный/указывает на дегидратацию или небезопасные практики (NATA 2011).':
    'Ritmo >1.5 % de masa corporal/semana — excesivo/indica deshidratación o prácticas inseguras (NATA 2011).',
  'Целевой темп приложения 0.5%/нед (М) / 0.4%/нед (Ж) — практика, не медицинская норма (ARM-специфичных РКИ нет); более быстрый темп — предупреждение, а не повод ускорять.':
    'Ritmo objetivo de la app 0.5 %/semana (H) / 0.4 %/semana (M) — práctica, no norma médica (no hay ECA específicos de ARM); un ritmo más rápido es una advertencia, no un motivo para acelerar.',
  'Общая ссылка-предупреждение из дисклеймера; ARM-специфичных протоколов воды/натрия не добавляет.':
    'Referencia general de advertencia del descargo; no añade protocolos de agua/sodio específicos de ARM.',
  'Не реализуются протоколы water loading / sodium loading/restriction / сауны / диуретиков.':
    'No se implementan protocolos de water loading / sodium loading/restriction / sauna / diuréticos.',
  'Во время нагрузки не допускать потери >2% массы тела от дефицита воды; индивидуальные потребности в жидкости варьируются, персональный план — со спортивным диетологом.':
    'Durante la carga, no permitir una pérdida >2 % de masa corporal por déficit de agua; las necesidades individuales de líquidos varían, plan personal — con dietista deportivo.',
  'Приложение не задаёт индивидуальный питьевой план и не рассчитывает потери жидкости; только общее предупреждение и направление к спортивному диетологу.':
    'La app no fija un plan individual de bebida ni calcula pérdidas de líquidos; solo una advertencia general y derivación a dietista deportivo.',
  'Индивидуальные потребности в жидкости варьируются; персональный план питания/гидратации — со спортивным диетологом.':
    'Las necesidades individuales de líquidos varían; plan personal de nutrición/hidratación — con dietista deportivo.',
  'Персональные цифры не выдаются; общая практика «по жажде, небольшими порциями» и врач/диетолог при вопросах.':
    'No se dan cifras personales; práctica general «según la sed, en pequeños sorbos» y médico/dietista si hay dudas.',
  'Гипогидратация снижает мышечную силу ~5.5%, выносливость ~8.3%, анаэробную мощность ~5.8%; активное обезвоживание хуже пассивного.':
    'La hipohidratación reduce la fuerza muscular ~5.5 %, la resistencia ~8.3 %, la potencia anaeróbica ~5.8 %; la deshidratación activa es peor que la pasiva.',
  'Приложение не поощряет активное обезвоживание/агрессивную сгонку; темп выше цели — предупреждение.':
    'La app no fomenta la deshidratación activa/el corte de peso agresivo; un ritmo por encima del objetivo es una advertencia.',
  'Избыток гипотоничной жидкости сверх потерь → дилюционная гипонатриемия (Na <135 ммоль/л; тошнота/головокружение/головная боль/спутанность/судороги); профилактика — пить по жажде, не перегружать водой; это не диагноз, при симптомах — к врачу.':
    'Exceso de líquido hipotónico sobre las pérdidas → hiponatremia dilucional (Na <135 mmol/L; náuseas/mareo/dolor de cabeza/confusión/convulsiones); prevención — beber según la sed, no sobrecargar con agua; esto no es un diagnóstico, con síntomas — al médico.',
  'После взвешивания — пить как обычно/по жажде небольшими порциями, не перегружать водой; при симптомах остановиться и обратиться к врачу.':
    'Después del pesaje — beber como siempre/según la sed en pequeños sorbos, no sobrecargar con agua; si aparecen síntomas, parar y acudir al médico.',
  'Быстрый набор веса после взвешивания не равен полному восстановлению гидратации/готовности; универсального превосходного протокола восстановления нет.':
    'La rápida recuperación de peso tras el pesaje no equivale a la restauración completa de hidratación/preparación; no existe un protocolo de recuperación universalmente superior.',
  'После взвешивания — привычная еда и питьё по жажде; набор веса ≠ полное восстановление гидратации/готовности.':
    'Después del pesaje — comida habitual y bebida según la sed; ganar peso ≠ restauración completa de hidratación/preparación.',
  '«Поза» в ARM = стойка/хват рефери (процедура старта/фолы, старт в ремне или referee grip по согласию); BB-позирование (минуты/удержания) к армрестлингу не применимо.':
    '«Pose» en ARM = postura/agarre de árbitro (procedimiento de inicio/faltas, inicio con correa o referee grip por acuerdo); el posado de BB (minutos/sostenes) no se aplica al pulso de brazos.',
  'Отдельные протоколы позирования/удержаний не добавляются; используются существующие arm-contest-sim / arm-warmup / arm-rulebook.':
    'No se añaden protocolos separados de posado/sostenes; se usan los existentes arm-contest-sim / arm-warmup / arm-rulebook.',
  'Практика/организационные напоминания, не медицинская рекомендация. {0} Агрессивная сгонка — только под наблюдением врача/диетолога. При признаках обезвоживания/боли/травмы — остановиться и обратиться к врачу. Правила сверяйте с организаторами (WAF 2026). Источники: Helms 2014 (doi:10.1186/1550-2783-11-20, PMID 24864135); ACSM 1996 (PMID 8926865); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104); ISSN 2025 (doi:10.1080/15502783.2025.2467909, PMID 40059405).':
    'Práctica/recordatorios organizativos, no recomendación médica. {0} Corte de peso agresivo — solo bajo supervisión de médico/dietista. Con signos de deshidratación/dolor/lesión — parar y acudir al médico. Verifica las reglas con los organizadores (WAF 2026). Fuentes: Helms 2014 (doi:10.1186/1550-2783-11-20, PMID 24864135); ACSM 1996 (PMID 8926865); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104); ISSN 2025 (doi:10.1080/15502783.2025.2467909, PMID 40059405).',
  'Сверить с организаторами весовую категорию и время взвешивания: окно 24–30 ч до первого дня старта (не раньше 30 ч и не позже 24 ч).':
    'Verifica con los organizadores la categoría de peso y la hora del pesaje: ventana 24–30 h antes del primer día de competición (ni antes de 30 h ni después de 24 h).',
  'WAF 2026 Rules, разд. 1.4.2 (взвешивание); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.2 (pesaje); verificar con los organizadores',
  'Уточнить возрастной зачёт: по WAF 2026 (1.5) возраст считается по календарному году.':
    'Aclarar la elegibilidad por edad: según WAF 2026 (1.5) la edad se cuenta por año calendario.',
  'WAF 2026 Rules, разд. 1.5 (возраст); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.5 (edad); verificar con los organizadores',
  'Проверить документы, заявку и мульти-заявки: по WAF 2026 (1.4.7) набор зачётов зависит от возрастной группы и Para-класса.':
    'Revisar documentos, inscripción e inscripciones múltiples: según WAF 2026 (1.4.7) el conjunto de clasificaciones depende del grupo de edad y la clase Para.',
  'WAF 2026 Rules, разд. 1.4.7 (мульти-зачёт); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.7 (multiclase); verificar con los organizadores',
  'Сверить сгонку к потолку категории (planWeightCut): темп приложения — практика, не медицинская норма (ARM-специфичных РКИ нет); оставить запас — вес должен регистрироваться в ноль, без скидки на одежду.':
    'Verifica el corte de peso al techo de categoría (planWeightCut): el ritmo de la app es práctica, no norma médica (no hay ECA específicos de ARM); deja margen — el peso debe registrarse a cero, sin descuento de ropa.',
  'WAF 2026 Rules, разд. 1.4; arm-competition-prep.engine.ts (planWeightCut); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104): >1.5% массы тела/нед — чрезмерно':
    'WAF 2026 Rules, sec. 1.4; arm-competition-prep.engine.ts (planWeightCut); NATA 2011 (doi:10.4085/1062-6050-46.3.322, PMID 21669104): >1.5 % de masa corporal/semana es excesivo',
  'Сон и еда привычные, без новых продуктов и экспериментов; питьё — как обычно, небольшими порциями.':
    'Sueño y comida habituales, sin productos nuevos ni experimentos; bebida — como siempre, en pequeños sorbos.',
  'общая спортивная практика (не медицинская рекомендация)': 'práctica deportiva general (no es recomendación médica)',
  'Собрать экипировку по правилам турнира (что разрешено — уточнить у организаторов); магнезию/канифоль и ремень проверить заранее.':
    'Preparar el equipamiento según las reglas del torneo (qué está permitido — aclarar con los organizadores); comprobar magnesio/resina y correa con antelación.',
  'WAF 2026 Rules, разд. 2.1–2.3 (оборудование), сверить с организаторами; arm-contest-sim.engine.ts (checklist)':
    'WAF 2026 Rules, sec. 2.1–2.3 (equipamiento), verificar con los organizadores; arm-contest-sim.engine.ts (checklist)',
  'Проверить вес на своих весах: если не укладываетесь в категорию — решить вопрос о переходе максимум на одну весовую выше (1.4.6) до взвешивания.':
    'Comprobar el peso en tu propia báscula: si no entras en la categoría — decidir el paso como máximo a una categoría superior (1.4.6) antes del pesaje.',
  'WAF 2026 Rules, разд. 1.4, 1.4.6; сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4, 1.4.6; verificar con los organizadores',
  'При боли или травме перед стартом — не терпеть: стоп-сигнал и обращение к врачу.':
    'Con dolor o lesión antes de la competición — no aguantar: señal de parada y acudir al médico.',
  'arm-pain-monitor.engine.ts; arm-return-to-load.engine.ts (это не диагноз и не лечение)':
    'arm-pain-monitor.engine.ts; arm-return-to-load.engine.ts (no es diagnóstico ni tratamiento)',
  'Взвешивание в ноль: без одежды и без скидки на одежду — вес регистрируется точно (например, 70 кг → 70.0 кг).':
    'Pesaje a cero: sin ropa y sin descuento de ropa — el peso se registra exacto (por ejemplo, 70 kg → 70.0 kg).',
  'WAF 2026 Rules, разд. 1.4 (взвешивание); сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4 (pesaje); verificar con los organizadores',
  'Если не укладываетесь в категорию — по WAF 2026 (1.4.6) можно перейти максимум на одну весовую категорию выше; решить до взвешивания и сверить с организаторами.':
    'Si no entras en la categoría — según WAF 2026 (1.4.6) puedes pasar como máximo a una categoría de peso superior; decidirlo antes del pesaje y verificar con los organizadores.',
  'WAF 2026 Rules, разд. 1.4.6; сверить с организаторами':
    'WAF 2026 Rules, sec. 1.4.6; verificar con los organizadores',
  'После взвешивания — пить как обычно/по жажде, небольшими порциями; привычная еда и электролиты; никаких манипуляций водой/натрием и никаких новых продуктов в день старта. Набор веса после взвешивания ≠ полное восстановление гидратации/готовности (Sun 2026, PMID 42827936).':
    'Después del pesaje — beber como siempre/según la sed, en pequeños sorbos; comida habitual y electrolitos; ninguna manipulación de agua/sodio y ningún producto nuevo el día de la competición. Ganar peso tras el pesaje ≠ restauración completa de hidratación/preparación (Sun 2026, PMID 42827936).',
  'общая спортивная практика (не медицинская рекомендация); без манипуляций водой/натрием; EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445); Sun 2026 SR/MA (PMID 42827936)':
    'práctica deportiva general (no es recomendación médica); sin manipulación de agua/sodio; EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445); Sun 2026 SR/MA (PMID 42827936)',
  'При признаках обезвоживания (головокружение, слабость, тошнота, судороги) или избытка воды/гипонатриемии (головная боль, спутанность) — остановиться и обратиться к врачу.':
    'Con signos de deshidratación (mareo, debilidad, náuseas, calambres) o exceso de agua/hiponatremia (dolor de cabeza, confusión) — parar y acudir al médico.',
  'общая пометка безопасности (ARM_MEET_DAY_DISCLAIMER); EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445) — не диагноз':
    'nota general de seguridad (ARM_MEET_DAY_DISCLAIMER); EAH Consensus 2015 (doi:10.1097/JSM.0000000000000221, PMID 26102445) — no es diagnóstico',
  'Разминка перед столом: плечи/локти/кисти, изометрия у стола и репетиция 30% ready-go.':
    'Calentamiento antes de la mesa: hombros/codos/muñecas, isometría en la mesa y ensayo de ready-go al 30 %.',
  'Кисть и локоть — без новых упражнений и новых движений: только знакомая разминка (день старта — не время новинок).':
    'Muñeca y codo — sin ejercicios nuevos ni movimientos nuevos: solo un calentamiento conocido (el día de la competición no es momento de novedades).',
  'На разминке не бороться: только техника и тайминг.': 'No luchar en el calentamiento: solo técnica y timing.',
  'Репетиция процедуры старта и фолов: set → Ready → Go → Stop, замирание по свистку.':
    'Ensayo del procedimiento de inicio y faltas: set → Ready → Go → Stop, congelarse al silbato.',
  'Партнёр и план на первые 2 хватки: вход в свою технику по готовности, без импровизации на столе.':
    'Pareja y plan para los primeros 2 agarres: entrar en tu técnica cuando estés listo, sin improvisar en la mesa.',
  'общая спортивная практика; arm-contest-sim.engine.ts (refereeFlow)':
    'práctica deportiva general; arm-contest-sim.engine.ts (refereeFlow)',
  'Стоп-сигнал при боли или травме: резкая или ночная боль — остановиться и обратиться к врачу.':
    'Señal de parada ante dolor o lesión: dolor agudo o nocturno — parar y acudir al médico.',
  'arm-pain-monitor.engine.ts (ARM_PAIN_MONITOR_DISCLAIMER); не диагноз и не лечение':
    'arm-pain-monitor.engine.ts (ARM_PAIN_MONITOR_DISCLAIMER); no es diagnóstico ni tratamiento',
  'За неделю до старта': 'Una semana antes de la competición',
  'День перед стартом': 'El día antes de la competición',
  Взвешивание: 'Pesaje',
  'Разминка перед столом': 'Calentamiento antes de la mesa',
  'Стол: старт и схватки': 'Mesa: inicio y combates',
  '{0}–{1} ч': '{0}–{1} h',
  'Дата старта «{0}» некорректна — окно взвешивания {1} проверьте вручную и сверьте с организаторами.':
    'La fecha de competición «{0}» no es válida — revisa manualmente la ventana de pesaje {1} y verifícala con los organizadores.',
  'Дата взвешивания «{0}» некорректна — окно {1} до старта проверьте вручную и сверьте с организаторами.':
    'La fecha de pesaje «{0}» no es válida — revisa manualmente la ventana {1} antes de la competición y verifícala con los organizadores.',
  'Взвешивание позже старта ({0} ч до старта) — проверьте даты: по WAF 2026 (1.4.2) взвешивание в окне {1} до первого дня старта; сверьте с организаторами.':
    'Pesaje después del inicio de la competición ({0} h antes del inicio) — revisa las fechas: según WAF 2026 (1.4.2) el pesaje es en la ventana {1} antes del primer día de competición; verifica con los organizadores.',
  'Взвешивание позже окна: до старта {0} ч при норме {1} (WAF 2026, 1.4.2) — уточните время у организаторов.':
    'Pesaje más tarde que la ventana: {0} h antes del inicio frente a la norma {1} (WAF 2026, 1.4.2) — aclara la hora con los organizadores.',
  'Взвешивание раньше окна: до старта {0} ч при норме {1} (WAF 2026, 1.4.2) — уточните время у организаторов.':
    'Pesaje más temprano que la ventana: {0} h antes del inicio frente a la norma {1} (WAF 2026, 1.4.2) — aclara la hora con los organizadores.',
  'Дата старта не указана — окно взвешивания {0} не проверить; уточните у организаторов.':
    'Fecha de competición no indicada — no se puede comprobar la ventana de pesaje {0}; acláralo con los organizadores.',
  'Взвешивание в окне {0} до первого дня старта (WAF 2026, 1.4.2): не раньше {1} ч и не позже {2} ч; точное окно и место уточните у организаторов.':
    'Pesaje en la ventana {0} antes del primer día de competición (WAF 2026, 1.4.2): ni antes de {1} h ni después de {2} h; aclara la ventana exacta y el lugar con los organizadores.',
  'Взвешивание после старта: {0} ч до старта — проверьте даты; окно {1} до первого дня старта (WAF 2026, 1.4.2).':
    'Pesaje después del inicio de la competición: {0} h antes del inicio — revisa las fechas; ventana {1} antes del primer día de competición (WAF 2026, 1.4.2).',
  'Взвешивание позже окна {0}: от взвешивания до старта {1} ч (по правилам WAF 2026 — не позже чем за {2} ч). Точное окно и место уточните у организаторов.':
    'Pesaje más tarde que la ventana {0}: {1} h desde el pesaje hasta el inicio (según las reglas WAF 2026 — no más tarde de {2} h antes). Aclara la ventana exacta y el lugar con los organizadores.',
  'Взвешивание раньше окна {0}: от взвешивания до старта {1} ч (по правилам WAF 2026 — не раньше чем за {2} ч). Точное окно и место уточните у организаторов.':
    'Pesaje más temprano que la ventana {0}: {1} h desde el pesaje hasta el inicio (según las reglas WAF 2026 — no antes de {2} h antes). Aclara la ventana exacta y el lugar con los organizadores.',
  'Взвешивание в окне {0} до старта: от взвешивания до старта {1} ч (WAF 2026, 1.4.2). Точное окно и место уточните у организаторов.':
    'Pesaje en la ventana {0} antes del inicio: {1} h desde el pesaje hasta el inicio (WAF 2026, 1.4.2). Aclara la ventana exacta y el lugar con los organizadores.',
  'Вес {0} кг выше потолка категории {1} кг на {2} кг — нужна сгонка к потолку или переход максимум на одну весовую выше (WAF 2026, 1.4.6); сверить с организаторами.':
    'El peso {0} kg supera el techo de categoría {1} kg en {2} kg — hace falta un corte al techo o pasar como máximo a una categoría superior (WAF 2026, 1.4.6); verificar con los organizadores.',
  'Вес {0} кг выше потолка категории {1} кг на {2} кг — сгонка к потолку или одна весовая выше (WAF 2026, 1.4.6); решить до взвешивания.':
    'El peso {0} kg supera el techo de categoría {1} kg en {2} kg — corte al techo o una categoría superior (WAF 2026, 1.4.6); decidir antes del pesaje.',
  'Вес {0} кг вписывается в категорию до {1} кг (запас {2} кг); взвешивание — строго в ноль (WAF 2026, 1.4).':
    'El peso {0} kg entra en la categoría hasta {1} kg (margen {2} kg); pesaje estrictamente a cero (WAF 2026, 1.4).',
  'Цель — категория до {0} кг; вес регистрируется в ноль (WAF 2026, 1.4).':
    'Objetivo — categoría hasta {0} kg; el peso se registra a cero (WAF 2026, 1.4).',
  'Текущий вес {0} кг; потолок категории и время взвешивания сверьте с организаторами.':
    'Peso actual {0} kg; verifica el techo de categoría y la hora del pesaje con los organizadores.',
  'Para-класс «{0}» не распознан — правило мульти-зачёта показано как для able-bodied; уточните у организаторов.':
    'Clase Para «{0}» no reconocida — regla de multiclase mostrada como para able-bodied; acláralo con los organizadores.',
  'Протокол разминки: {0} мин — {1}': 'Protocolo de calentamiento: {0} min — {1}',
  тяж: 'pesada',
  техника: 'técnica',
  памп: 'bombeo',
  лёг: 'ligera',
  норма: 'normal',
  осторожно: 'precaución',
  разгрузка: 'descarga',
  'стоп-нагрузка': 'parada de carga',
  'нет данных': 'sin datos',
  стандартный: 'estándar',
  разгрузочный: 'descarga',
  удержание: 'mantenimiento',
  расширенный: 'ampliado',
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
  стресс: 'estrés',
  'выбор упражнений: скоринг v2 (стиль/уровень/SFR/усталость; эвристика)':
    'selección de ejercicios: scoring v2 (estilo/nivel/SFR/fatiga; heurística)',
  'PED-контекст: фаза {0}, буст {1}': 'Contexto PED: fase {0}, boost {1}',
  'PED-контекст недоступен — план без ПЭД-допущений.': 'Contexto PED no disponible — plan sin supuestos de PED.',
  'PRO-5 safety недоступен — гейты пропущены': 'PRO-5 safety no disponible — controles omitidos',
  '🧪 Калибровка ({0}): {1}.': '🧪 Calibración ({0}): {1}.',
  'калибровка недоступна — веса без патча': 'calibración no disponible — pesos sin ajuste',
  'матчап недоступен — объём без поправки на оппонента': 'matchup no disponible — volumen sin ajuste por el rival',
  'RFD-блок недоступен — скоростной протокол пропущен': 'Bloque RFD no disponible — protocolo de velocidad omitido',
  'L/R сплит: {0}': 'Split L/R: {0}',
  'L/R-сплит недоступен — добивка пропущена': 'Split L/R no disponible — remate omitido',
  'Table-IQ недоступен — рычаги фолов/срывов не применены':
    'Table-IQ no disponible — palancas de faltas/salidas no aplicadas',
  'PED-адаптация недоступна — MRV boost отключён': 'Adaptación PED no disponible — MRV boost desactivado',
  'PED-пометка недоступна': 'Nota PED no disponible',
  'неизвестный PED: MRV boost отключён': 'PED desconocido: MRV boost desactivado',
  'HRV {0} vs baseline {1}: recovery ×{2} (эвристика)': 'HRV {0} vs baseline {1}: recovery ×{2} (heurística)',
  'HRV z={0}: recovery ×{1} (эвристика)': 'HRV z={0}: recovery ×{1} (heurística)',
  'recoveryMultOverride={0} (PRO-оверрайд)': 'recoveryMultOverride={0} (anulación PRO)',
  'стаж {0} лет (интерпретация объёма/предупреждений)': 'experiencia {0} años (interpretación del volumen/avisos)',
  'прогрессия: ставки по умолчанию': 'progresión: tasas por defecto',
  'ACWR недоступен — объём без поправки дневника': 'ACWR no disponible — volumen sin ajuste del diario',
  'loadStrategy={0} → progressionStyle={1} (эвристика)': 'loadStrategy={0} → progressionStyle={1} (heurística)',
  'обратная связь по дневнику недоступна — кросс-мезо по плановой ставке':
    'retroalimentación del diario no disponible — cross-meso por tasa planificada',
  'предыдущий план недоступен — кросс-мезо прогрессия пропущена':
    'plan anterior no disponible — progresión cross-meso omitida',
  тренировка: 'entrenamiento',
  '🩺 Баланс ротаторов плеча (ER:IR risk — диагностика): shoulder_stab {0}→{1}/нед (кап MRV {2}).':
    '🩺 Balance de rotadores del hombro (ER:IR risk — diagnóstico): shoulder_stab {0}→{1}/semana (tope MRV {2}).',
  'masters-профиль недоступен — делод-каденс по умолчанию':
    'perfil masters no disponible — cadencia de descarga por defecto',
  'Цикл {0} ({1}{2}): {3}.': 'Ciclo {0} ({1}{2}): {3}.',
  'Тейпер-пресет: {0} (финализатор, делоад/пик не режутся заранее).':
    'Preajuste de taper: {0} (finalizador, la descarga/pico no se recortan de antemano).',
  'Цикл {0}: {1} — без согласия построен базовый план (фазы по умолчанию).':
    'Ciclo {0}: {1} — plan base construido sin consentimiento (fases por defecto).',
  'цикл недоступен — фазы по умолчанию': 'ciclo no disponible — fases por defecto',
  'Старт из даты': 'Competición desde fecha',
  '🏁 Старт из даты {0}: авто-пик Н{1} ({2}, {3} нед от {4}) — тейпер-окно и восстановление построены.':
    '🏁 Competición desde fecha {0}: auto-pico S{1} ({2}, {3} semanas desde {4}) — ventana de taper y recuperación construidas.',
  '🏁 Дата старта {0} уже прошла или сегодня — авто-пик не строится, только гейты готовности.':
    '🏁 La fecha de competición {0} ya pasó o es hoy — no se construye auto-pico, solo controles de preparación.',
  '🏁 Дата старта {0} вне окна плана ({1} нед) — авто-пик не строился, только гейты готовности.':
    '🏁 La fecha de competición {0} está fuera de la ventana del plan ({1} semanas) — auto-pico no construido, solo controles de preparación.',
  'мульти-старты недоступны — единый хвост тейпера': 'múltiples competiciones no disponibles — cola de taper única',
  'чек-ин недели недоступен': 'check-in semanal no disponible',
  'боль-монитор недоступен — вердикт боли не применён':
    'monitor de dolor no disponible — veredicto de dolor no aplicado',
  'per-muscle нагрузка недоступна': 'carga por músculo no disponible',
  'тейпер-стейт по умолчанию': 'estado de taper por defecto',
  'режим «{0}», {1} нед, объём ×{2}, интенсивность ×{3}': 'modo «{0}», {1} semanas, volumen ×{2}, intensidad ×{3}',
  'Н{0}': 'S{0}',
  'Н{0}–Н{1}': 'S{0}–S{1}',
  'Движок рекомендует +1 нед, но окно в плане не расширяется (множители 1/1).':
    'El motor recomienda +1 semana, pero la ventana del plan no se amplía (multiplicadores 1/1).',
  'Адаптивный тейпер (практика/эвристика, не медицинская норма): {0} — хвост управляется пресетом цикла, адаптивные множители не применялись ({1} нед).':
    'Taper adaptativo (práctica/heurística, no norma médica): {0} — la cola se controla con el preajuste del ciclo, multiplicadores adaptativos no aplicados ({1} semanas).',
  'Адаптивный тейпер (практика/эвристика, не медицинская норма): {0} — объём к цели и интенсивность к весу хвоста {1} ({2} нед, поверх фазового среза).{3}':
    'Taper adaptativo (práctica/heurística, no norma médica): {0} — volumen hacia el objetivo e intensidad hacia el peso de la cola {1} ({2} semanas, sobre el corte de fase).{3}',
  'Адаптивный тейпер (практика/эвристика, не медицинская норма): хвостового окна тейпера в конце плана нет — множители не применялись ({0}).':
    'Taper adaptativo (práctica/heurística, no norma médica): no hay ventana de cola de taper al final del plan — multiplicadores no aplicados ({0}).',
  'адаптивный тейпер недоступен — хвостовое окно без адаптации':
    'taper adaptativo no disponible — ventana de cola sin adaptación',
  'PRO-оркестратор недоступен — базовый план': 'Orquestador PRO no disponible — plan base',
  'autoDeload week1: {0} (практика/эвристика)': 'autoDeload week1: {0} (práctica/heurística)',
  'Grip-RPE протокол недоступен — базовая нагрузка': 'Protocolo Grip-RPE no disponible — carga base',
  'Н{0} {1}: упражнение исключено травмой; безопасная замена не найдена.':
    'S{0} {1}: ejercicio excluido por lesión; no se encontró sustituto seguro.',
  'Н{0} {1}: нет безопасного упражнения для equipment/ограничений; произвольная замена не используется.':
    'S{0} {1}: no hay ejercicio seguro para el equipo/restricciones; no se usa un sustituto arbitrario.',
  'проверка workMax недоступна — вес отмечен как ориентир':
    'comprobación de workMax no disponible — peso marcado como referencia',
  'RFD-скорость {0}×3 @RPE8: ускорение через весь диапазон, отдых 90с · {1}':
    'Velocidad RFD {0}×3 @RPE8: aceleración en todo el rango, descanso 90 s · {1}',
  '· пережим 8–12с (дожим)': '· sobreapriete 8–12 s (cierre)',
  '· негативы 5с': '· negativas 5 s',
  '· 💧 drop-set: −30% вес, без отдыха': '· 💧 drop-set: −30 % peso, sin descanso',
  '· нагрузка по RIR (кг для этого снаряда не задаются)': '· carga por RIR (los kg no se fijan para este implemento)',
  '· вес ориентир — задайте workMax': '· peso de referencia — define workMax',
  'Н{0} {1}: канон {2} упражнений — сняты {3} (все оставшиеся primary, переносить некуда).':
    'S{0} {1}: canon de {2} ejercicios — retirados {3} (todos los restantes son primary, no hay dónde moverlos).',
  '🎯 Медли-фокус: {0}': '🎯 Foco de medley: {0}',
  'медли-фокус недоступен — ротация не добавлена': 'foco de medley no disponible — rotación no añadida',
  '{0}⚖️ вес ≤ {1} кг': '{0}⚖️ peso ≤ {1} kg',
  '(часть снята MRV-капом)': '(parte retirada por el tope MRV)',
  'база-якорь недоступна — сессия LegsCore пропущена': 'ancla base no disponible — sesión LegsCore omitida',
  '🧪 Калибровочная неделя 1: тестовый блок вставлен — введите факт и пересоберите план.':
    '🧪 Semana de calibración 1: bloque de test insertado — introduce el dato real y reconstruye el plan.',
  'калибровочная неделя недоступна': 'semana de calibración no disponible',
  'симуляция старта недоступна — финальная неделя без симуляции':
    'simulación de competición no disponible — semana final sin simulación',
  'Table-IQ инъекция недоступна — коррекции стола не добавлены':
    'inyección Table-IQ no disponible — correcciones de mesa no añadidas',
  '{0} + слабой ({1}): без запаса до MRV — 2 подх. из этих унилатерально':
    '{0} + débil ({1}): sin margen hasta MRV — 2 series de estas unilateralmente',
  '{0} + унилатерально слабой ({1}): +{2} сверху': '{0} + unilateralmente débil ({1}): +{2} encima',
  'L/R добивка недоступна — унилатеральные сеты не добавлены':
    'remate L/R no disponible — series unilaterales no añadidas',
  'Дисциплина: {0}, техника: {1}, цель: {2}, уровень: {3}': 'Disciplina: {0}, técnica: {1}, objetivo: {2}, nivel: {3}',
  'Сплит: {0} ({1}x/{2}дн)': 'Split: {0} ({1}x/{2} días)',
  'Сильные зоны ({0}) — поддерживающий объём ×0.9: приоритет слабым зонам.':
    'Zonas fuertes ({0}) — volumen de mantenimiento ×0.9: prioridad a las zonas débiles.',
  'Периодизация: {0}': 'Periodización: {0}',
  'Мезо-блоки: {0}.': 'Bloques meso: {0}.',
  'Прогрессия double: повторы +1/нед в блоке (до +3), вес +2.5% между блоками; RIR держит цель.':
    'Progresión double: repeticiones +1/semana dentro del bloque (hasta +3), peso +2.5 % entre bloques; RIR mantiene el objetivo.',
  'Прогрессия wave: тяжёлая/средняя/лёгкая недели внутри блока (+1.5% базы за блок).':
    'Progresión wave: semanas pesada/moderada/ligera dentro del bloque (+1.5 % de base por bloque).',
  '🖐️ Снаряд платформы: приоритет «{0}» в пулах хвата (ориентир — шкала платформы).':
    '🖐️ Implemento de plataforma: prioridad «{0}» en los pools de agarre (referencia — escala de plataforma).',
  'Факт превысил план: {0} — ставка {1} на эти мышцы.':
    'El dato real superó el plan: {0} — tasa {1} para estos músculos.',
  '⛔ Плато по факту: {0} — вес −2%, проверьте сон/питание.':
    '⛔ Meseta según datos reales: {0} — peso −2 %, revisa sueño/nutrición.',
  'Плато факта (дневник): {0} — ставка мезо снижена.': 'Meseta de datos reales (diario): {0} — tasa meso reducida.',
  '🩺 Готовность красная: первая неделя — разгрузка (60%, RIR+2) до восстановления.':
    '🩺 Preparación roja: primera semana — descarga (60 %, RIR+2) hasta recuperarse.',
  'Готовность жёлтая: неделя 1 — объём ×{0} (цель 0.85, округление по сетам), RIR+1 (практика авторегуляции, не мед. норма).':
    'Preparación amarilla: semana 1 — volumen ×{0} (objetivo 0.85, redondeo por series), RIR+1 (práctica de autorregulación, no norma médica).',
  'Готовность жёлтая: неделя 1 — все упражнения по 1 сету, объём не снизить; RIR+1 не применён (практика).':
    'Preparación amarilla: semana 1 — todos los ejercicios 1 serie, no se puede reducir el volumen; RIR+1 no aplicado (práctica).',
  'Готовность жёлтая: неделя 1 уже делод/тейпер/пик — авторегуляция не применена (практика).':
    'Preparación amarilla: la semana 1 ya es descarga/taper/pico — autorregulación no aplicada (práctica).',
  'Неделя 1 — разгрузка (как при красной готовности).': 'Semana 1 — descarga (como con preparación roja).',
  'План короче 3 нед — разгрузка недели 1 не применялась.':
    'Plan de menos de 3 semanas — la descarga de la semana 1 no se aplicó.',
  '🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): вердикт «{0}»{1}. {2}':
    '🩹 Monitor de dolor (Silbernagel, regla de progresión, no diagnóstico): veredicto «{0}»{1}. {2}',
  '🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): вердикт «{0}»{1}. Изменений в плане нет{2}':
    '🩹 Monitor de dolor (Silbernagel, regla de progresión, no diagnóstico): veredicto «{0}»{1}. Sin cambios en el plan{2}',
  '🩹 Боль-монитор (Silbernagel, правило прогрессии, не диагноз): нет данных — {0}.':
    '🩹 Monitor de dolor (Silbernagel, regla de progresión, no diagnóstico): sin datos — {0}.',
  'Возврат к нагрузке ({0}): вес ≤ {1}% workMax, RIR ≥ {2}, холд ≤ {3}с (практика/эвристика)':
    'Regreso a la carga ({0}): peso ≤ {1} % workMax, RIR ≥ {2}, sostén ≤ {3} s (práctica/heurística)',
  '; фаза hold: нагрузка ограничена 0% — не медицинское назначение, при острой боли стоп/врач':
    '; fase hold: carga limitada al 0 % — no es prescripción médica, con dolor agudo parar/médico',
  '⚠ Лаб-коррекция: {0}': '⚠ Corrección de laboratorio: {0}',
  '🗓 Чек-ин недели: {0}': '🗓 Check-in semanal: {0}',
  'Чек-ин: боль локтя {0}/10 две недели — первая неделя разгрузочная.':
    'Check-in: dolor de codo {0}/10 durante dos semanas — la primera semana es de descarga.',
  '{0} (7д {1} vs ср.{2}, ×{3})': '{0} (7 d {1} vs prom. {2}, ×{3})',
  '⚖️ Локальная перегрузка дневника: {0} — первые 2 недели объём ×0.8, контроль восстановления.':
    '⚖️ Sobrecarga local del diario: {0} — primeras 2 semanas volumen ×0.8, control de recuperación.',
  'Локальная перегрузка дневника: {0}.': 'Sobrecarga local del diario: {0}.',
  '⚖️ ACWR danger (хаб): {0} — первые 2 недели объём ×0.8 (тот же коэффициент, что перегрузка дневника), контроль восстановления.':
    '⚖️ ACWR danger (hub): {0} — primeras 2 semanas volumen ×0.8 (mismo coeficiente que la sobrecarga del diario), control de recuperación.',
  'ACWR danger по мышцам: {0}.': 'ACWR danger por músculo: {0}.',
  '💧 Drop-set: +{0} мини-сетов на памп-изоляции (гипертрофия, без отдыха).':
    '💧 Drop-set: +{0} mini-series en aislamiento de bombeo (hipertrofia, sin descanso).',
  '⚖️ Сгонка к старту: {0}': '⚖️ Corte de peso para la competición: {0}',
  '⛔ Безопасность весогонки: {0}': '⛔ Seguridad del corte de peso: {0}',
  'Весогонка заблокирована гейтом безопасности: {0}.': 'Corte de peso bloqueado por el control de seguridad: {0}.',
  'Весогонка (осторожно): {0}': 'Corte de peso (precaución): {0}',
  '🔄 Дневник: ACWR danger — первая неделя построена как разгрузка (60%, RIR+2) до восстановления.':
    '🔄 Diario: ACWR danger — primera semana construida como descarga (60 %, RIR+2) hasta recuperarse.',
  '🏋️ База-якорь: LegsCore-сессия 1×/нед (присед/тяга/фермер) — side-цепь и общий тонус.':
    '🏋️ Ancla base: sesión LegsCore 1×/semana (sentadilla/peso muerto/granjero) — cadena lateral y tono general.',
  'PRO-PLAN: дней/нед {0} vs сплит ~{1} — выберите сплит под свою частоту.':
    'PRO-PLAN: días/semana {0} vs split ~{1} — elige un split para tu frecuencia.',
  'Прогрессия весов +{0}%/нед{1} + кросс-мезо ×{2}{3}.': 'Progresión de pesos +{0} %/semana{1} + cross-meso ×{2}{3}.',
  'пояснение прогрессии недоступно': 'explicación de la progresión no disponible',
  'Masters 50+: делоад каждая 3-я неделя (longevity Devon-трек).':
    'Masters 50+: descarga cada 3.ª semana (vía longevity Devon).',
  'Специализация: {0}': 'Especialización: {0}',
  'Стол 3/2/1: {0} (умеренная 50-75% 1-3 мин / тяжёлая 75-100% 10с-1мин / стресс 100-125% 5-10с)':
    'Mesa 3/2/1: {0} (moderada 50-75 % 1-3 min / pesada 75-100 % 10 s-1 min / estrés 100-125 % 5-10 s)',
  'Сессии за столом: цель {0}%, факт {1}%; минуты {2}; цель применяется к доле сессий.':
    'Sesiones de mesa: objetivo {0} %, real {1} %; minutos {2}; el objetivo se aplica a la proporción de sesiones.',
  'Бюджет: recovery×{0} lab×{1} nutrition×{2} ped×{3} tendon×{4} (кап сухожилий 1.2×)':
    'Presupuesto: recovery×{0} lab×{1} nutrition×{2} ped×{3} tendon×{4} (tope de tendón 1.2×)',
  'Лимит сухожилий {0}/нед для сгибателей кисти, пронаторов и супинаторов':
    'Límite de tendón {0}/semana para flexores de muñeca, pronadores y supinadores',
  'Кросс-мезо: веса +2.5% от предыдущего мезоцикла ({0} групп)':
    'Cross-meso: pesos +2.5 % del mesociclo anterior ({0} grupos)',
  'Лестница {0}: {1}{2}% за мезоцикл — {3}.': 'Escalera {0}: {1}{2} % por mesociclo — {3}.',
  'медли/лестница прогрессии недоступна — переход пропущен':
    'progresión de medley/escalera no disponible — transición omitida',
  'Матчап: {0}': 'Emparejamiento: {0}',
  'L/R добивка: +{0} слабой ({1}) в клампе MRV.': 'Remate L/R: +{0} débil ({1}) en el clamp MRV.',
  'PRO-5: RIR по карте StrengthLog (W1–4 RPE7–8 → RIR2–3; W5–8 RPE8–9 → RIR1–2).':
    'PRO-5: RIR según el mapa StrengthLog (W1–4 RPE7–8 → RIR2–3; W5–8 RPE8–9 → RIR1–2).',
  'PRO-5: синглы Ларратта 5×1 @92% в {0} нед. (полная лесенка 17–18 — практика, микрошаг {1} кг).':
    'PRO-5: singles de Larratt 5×1 @92 % en {0} sem. (escalera completa 17–18 — práctica, micro-paso {1} kg).',
  'Честная деградация: {0}.': 'Degradación honesta: {0}.',
  'PRO-5: под цикл {0} подходит сплит «{1}» — переключите в 1 клик (сейчас ~{2}×/нед vs {3}×/нед).':
    'PRO-5: para el ciclo {0} encaja el split «{1}» — cambia en 1 clic (ahora ~{2}×/semana vs {3}×/semana).',
  'подбор сплита под цикл недоступен': 'selección de split para el ciclo no disponible',
  'peak-протокол хвата недоступен — базовая методика': 'protocolo de pico de agarre no disponible — metodología base',
  'пул-чек недоступен': 'comprobación de pool no disponible',
  'hook-кап недоступен': 'tope de hook no disponible',
  'CoC-гейты недоступны': 'controles CoC no disponibles',
  '{0} 🧤 Блок разминки 10–15 мин обязателен (холод/без разминки).':
    '{0} 🧤 Bloque de calentamiento 10–15 min obligatorio (frío/sin calentamiento).',
  '⚙️ Генерация v2: {0}.': '⚙️ Generación v2: {0}.',
  'Расписание: {0} → сплит «{1}» (авто-подбор).': 'Horario: {0} → split «{1}» (selección automática).',
  'Класс (авто из веса/пола): {0} (WAF-сетка; нормативная справка).':
    'Clase (automática por peso/sexo): {0} (tabla WAF; referencia normativa).',
  'Лимит времени сессии: {0} мин (бюджет упражнений/сетов — эвристика).':
    'Límite de tiempo de sesión: {0} min (presupuesto de ejercicios/series — heurística).',
  'Режим «меньше многосуставных»: приоритет изоляции/меньше усталости (эвристика).':
    'Modo «menos multiarticulares»: prioridad a aislamiento/menos fatiga (heurística).',
  'Ограничение осевой нагрузки: осевые упражнения исключаются (правило безопасности).':
    'Restricción de carga axial: se excluyen los ejercicios axiales (regla de seguridad).',
  'Авто-делоад: триггер «{0}» — первая неделя разгрузочная (практика).':
    'Descarga automática: disparador «{0}» — primera semana de descarga (práctica).',
  'Ограничения выбора не применены — проверьте avoidAxialLoad/fewerCompound.':
    'Restricciones de selección no aplicadas — revisa avoidAxialLoad/fewerCompound.',
  'Лимит времени сессии не применён — проверьте maxSessionMinutes.':
    'Límite de tiempo de sesión no aplicado — revisa maxSessionMinutes.',
  'Cup — старт (кисть открывается на ReadyGo)': 'Cup — inicio (la muñeca se abre en el ReadyGo)',
  'лучезапястный (flexion)': 'muñeca (flexión)',
  'сгибание лучезапястного сустава (сгибатели кисти)': 'flexión de la articulación de la muñeca (flexores de muñeca)',
  'Потеря флексии кисти на старте → leverage -30% (GoldenGrip chain). Wrist уходит в extension, рука открывается — соперник накрывает.':
    'Pérdida de flexión de muñeca en el inicio → leverage -30 % (cadena GoldenGrip). La muñeca se va a extensión, el brazo se abre — el rival cubre.',
  'Ремень через фалангу, локоть ≤120°, кисть к мизинцу (РН). Статика 10с + динамика 6-10.':
    'Correa sobre la falange, codo ≤120°, muñeca hacia el meñique (dirección de trabajo). Estática 10 s + dinámica 6-10.',
  'Перегрузка старта cup — ремень + РН.': 'Sobrecarga del inicio cup — correa + dirección de trabajo.',
  'Кузнецов I/II РУ/РН': 'Kuznetsov I/II direcciones de trabajo',
  'Cup — удержание под тягой (mid)': 'Cup — sostén bajo tirón (mid)',
  'лучезапястный (flexion под нагрузкой)': 'muñeca (flexión bajo carga)',
  'лучезапястный сустав + пальцы (подъём кисти)': 'articulación de la muñeca + dedos (subida de muñeca)',
  'Удержание cup под внешней тягой соперника — изометрический провал в середине. Слабый rising + thumb → кисть разворачивают.':
    'Sostener el cup frente al tirón externo del rival — fallo isométrico en el medio. Rising + thumb débiles → giran la muñeca.',
  'Удержание 10-15с в РУ + тяга ремнём к себе. Не тянуть локтем.':
    'Sostén 10-15 s en la dirección de trabajo + tirón con correa hacia ti. No tirar con el codo.',
  'Изометрия удержания cup.': 'Isometría de sostén cup.',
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
  'Топролл — pronation 5×5 heavy.': 'Toproll — pronación 5×5 heavy.',
  'Пронация — lock не держит под нагрузкой': 'Pronación — el lock no aguanta bajo carga',
  'предплечье (pronation lock)': 'antebrazo (pronation lock)',
  'пронация (фиксация, предплечье 140°+)': 'pronación (fijación, antebrazo 140°+)',
  'Lock — удержание pron под нагрузкой соперника (12.47% асимметрии элиты — Bezkorovainyi). Слабый endurance → срыв наружу.':
    'Lock — mantener pron bajo la carga del rival (12.47 % de asimetría élite — Bezkorovainyi). Resistencia débil → escape hacia fuera.',
  'High-torque ремень + удержание 10с в lock. Пульсы для tendon.':
    'Correa high-torque + sostén 10 s en el lock. Pulsos para el tendon.',
  'Pron lock — статика + heavy.': 'Pron lock — estática + heavy.',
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
  'Side — gated, только с контролем кисти.': 'Side — gated, solo con control de muñeca.',
  'Бок — дожимание к подушке (humerus риск)': 'Lateral — pin a la almohadilla (riesgo de húmero)',
  'плечо/локоть (pin)': 'hombro/codo (pin)',
  'плечо: внутренняя ротация + локоть 90°': 'hombro: rotación interna + codo 90°',
  'Финиш — максимальный torque + изгиб humerus (spiral fracture 90% травм, radial nerve 22% — PMC 10315927). Ранний side без кисти → перелом.':
    'Final — torque máximo + flexión del húmero (fractura espiral 90 % de las lesiones, nervio radial 22 % — PMC 10315927). Side temprano sin muñeca → fractura.',
  'Ремень на столе, вектор как в борьбе, не на блоке. Изометрия 10с макс.':
    'Correa en la mesa, vector como en el combate, no en polea. Isometría 10 s máx.',
  'Pin — только ремнём, humerus guard.': 'Pin — solo con correa, humerus guard.',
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
  локт: 'codo',
  предплечье: 'antebrazo',
  прона: 'pronación',
  супи: 'supinación',
  лучезапяст: 'muñeca',
  кист: 'mano',
  запяст: 'muñeca',
  плеч: 'hombro',
  привед: 'aducción',
  внутренн: 'interna',
  '{0}: угол {1}° в диапазоне {2}-{3}° ✅': '{0}: ángulo {1}° en rango {2}-{3}° ✅',
  '{0}: {1}° вне {2}-{3}° → {4}': '{0}: {1}° fuera de {2}-{3}° → {4}',
  'Ж Гайдученко 77.2, 22.09.2012 (AUSA W80+ Hafsa Mason 80.0, 21.08.2024 — классовый лидерборд, не WR)':
    'F Gaiduchenko 77.2, 22.09.2012 (AUSA W80+ Hafsa Mason 80.0, 21.08.2024 — leaderboard de clase, no WR)',
  'Тюкалов 130.5, 30.06.2013': 'Tyukalov: 130.5 (30.06.2013)',
  'RT левая': 'RT izquierda',
  'RT правая': 'RT derecha',
  'Pinch-блок кг': 'Pinza bloque kg',
  'Pinch левая': 'Pinza izquierda',
  'Pinch правая': 'Pinza derecha',
  'Pinch-удержание': 'Sostén de pinza',
  'CoC гриппер': 'Gripper CoC',
  'Excalibur 50мм': 'Excalibur 50 mm',
  'Hub левая': 'Hub izquierda',
  'Hub правая': 'Hub derecha',
  факт: 'dato',
  базовый: 'básico',
  соревновательный: 'competitivo',
  элита: 'élite',
  мужской: 'masculino',
  женский: 'femenino',
  'WR {0} кг ({1})': 'WR: {0} kg ({1})',
  'внутренний ориентир {0} кг ({1})': 'referencia interna {0} kg ({1})',
  'WR {0} кг': 'WR: {0} kg',
  'WR М №4 30.98 с (Таннер Меркл, 27.01.2019) — ориентир, лидерборд IronMind':
    'WR M n.º 4 30.98 s (Tanner Merkle, 27.01.2019) — referencia, leaderboard de IronMind',
  'WR Ж №2 47.17 с (Людмила Гайдученко, 17.11.2026) — ориентир, лидерборд IronMind (прошлый WR — Эми Уоттлз 45.42, 26.01.2014; AUSA — 45.42)':
    'WR F n.º 2 47.17 s (Lyudmila Gaiduchenko, 17.11.2026) — referencia, leaderboard de IronMind (WR anterior — Amy Wattles 45.42, 26.01.2014; AUSA — 45.42)',
  'WR М №3 58.53 с (Дмитрий Суховаров, 14.05.2016) — ориентир, лидерборд IronMind':
    'WR M n.º 3 58.53 s (Dmitriy Suhovarov, 14.05.2016) — referencia, leaderboard de IronMind',
  'Support отстаёт: толстый гриф/RT-объём первым в неделе, crush и pinch после (приоритет IronMind).':
    'Support va atrás: volumen de barra gruesa/RT primero en la semana, crush y pinch después (prioridad IronMind).',
  'Pinch отстаёт: plate pinch 3×20–30 с, 2–3×/нед, шаг +2.5–5% в 1–2 нед (ожидание +15–30% за 8–12 нед).':
    'Pinch va atrás: plate pinch 3×20–30 s, 2–3×/semana, paso +2.5–5 % en 1–2 semanas (expectativa +15–30 % en 8–12 semanas).',
  'Crush отстаёт: warm 10–12 → work 5–7 до отказа 1–3 сета → challenge частички/негативы/холды, 2–3×/нед (CoC FAQ).':
    'Crush va atrás: warm 10–12 → work 5–7 al fallo 1–3 series → challenge parciales/negativas/sostenes, 2–3×/semana (CoC FAQ).',
  'Excalibur — факт без %: сверься с классовой таблицей SAR своей весовой, добивка support+pinch.':
    'Excalibur — dato sin %: consulta la tabla de clase SAR de tu categoría, remate support+pinch.',
  'замер тренировочный, не зачётный (есть «нет» в чек-листе правил)':
    'medición de entrenamiento, no válida (hay un «no» en la lista de reglas)',
  'замер по правилам (оригинал, DOH, без лямок/hook, мел+протирка, калибровка)':
    'medición según reglas (original, DOH, sin correas/hook, tiza+limpieza, calibración)',
  'чек-лист правил не заполнен — замер тренировочный': 'lista de reglas sin completar — medición de entrenamiento',
  '{0} кг': '{0} kg',
  '{0} (сверяется с Saxon 3"×4" лидербордом)': '{0} (se compara con el leaderboard Saxon 3"×4")',
  '{0} с': '{0} s',
  'норма 15 с (внутренний ориентир, в avgWR не входит)': 'norma 15 s (referencia interna, no entra en avgWR)',
  'ступени IronMind (0 = Trainer · No.3 = 280 lb ≈ 127 кг — плоскость сертификации); poundage-оценка, не замер':
    'escalones de IronMind (0 = Trainer · No.3 = 280 lb ≈ 127 kg — plano de certificación); estimación por poundage, no medición',
  '{0} с (№{1})': '{0} s (n.º {1})',
  'открытый класс ЧМ APL 2017: М125/Ж83; норматив SAR по весовой (ред. 01.07.2025) — к % не сводится':
    'clase open del Campeonato Mundial APL 2017: M125/F83; estándar SAR por categoría (ed. 01.07.2025) — no se reduce a %',
  'Raptor 1.75": лидерборд Armlifting USA — к % не сводим (факт)':
    'Raptor 1.75": leaderboard de Armlifting USA — no se reduce a % (dato)',
  'Country Crush 2": лидерборд Armlifting USA — к % не сводим (факт)':
    'Country Crush 2": leaderboard de Armlifting USA — no se reduce a % (dato)',
  'Grandfather Clock: лидерборд Armlifting USA — к % не сводим (факт)':
    'Grandfather Clock: leaderboard de Armlifting USA — no se reduce a % (dato)',
  'Anvil SSE: лидерборд Armlifting USA — к % не сводим (факт)':
    'Anvil SSE: leaderboard de Armlifting USA — no se reduce a % (dato)',
  'Saxon 2×5 medley: лидерборд Armlifting USA — к % не сводим (факт)':
    'Saxon 2×5 medley: leaderboard de Armlifting USA — no se reduce a % (dato)',
  'Введи замеры снарядов — посчитаем %WR и слабейший снаряд':
    'Introduce las mediciones de implementos — calcularemos %WR y el implemento más débil',
  '· WR-среднее {0}% по {1} сн.': '· promedio WR {0} % en {1} impl.',
  '· ориентиры {0}%': '· referencias {0} %',
  '· RT-асимметрия {0}%': '· asimetría RT {0} %',
  '· Pinch-асимметрия {0}%': '· asimetría Pinch {0} %',
  'Отстаёт: {0} ({1}%) — бить его. Многоборье: среднее {2}% по {3} сн.{4}{5}{6}{7}':
    'Va atrás: {0} ({1} %) — atacarlo. Multidisciplina: promedio {2} % en {3} impl.{4}{5}{6}{7}',
  'Только факты без % ({0}) — добавь RT/Hub/Pinch-кг для %WR':
    'Solo datos sin % ({0}) — añade RT/Hub/Pinch kg para %WR',
  'Нормы: % от WR IronMind/Armlifting USA; уровни base/comp/elite по шкале (WR или ориентира); внутренние ориентиры — хаб':
    'Normas: % del WR de IronMind/Armlifting USA; niveles base/comp/elite por escala (WR o referencia); referencias internas — hub',
  '<tr><td colspan="6">Замеров нет</td></tr>': '<tr><td colspan="6">Sin mediciones</td></tr>',
  '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Армлифтинг-диагностика':
    '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Diagnóstico de armlifting',
  '· WR-среднее': '· promedio WR',
  '· ориентиры': '· referencias',
  '<h1>Армлифтинг-диагностика —': '<h1>Diagnóstico de armlifting —',
  '</h1><div class="meta">Пол:': '</h1><div class="meta">Sexo:',
  '· снарядов:': '· implementos:',
  '· среднее': '· promedio',
  '· тотал': '· total general',
  'кг</div><div class="meta"><b>': 'kg</div><div class="meta"><b>',
  '<div class="meta">Рецепт:': '<div class="meta">Receta:',
  '(эвристика приложения: шаг 2.5/5 кг; формат события — LMS / Super Series / Worlds medley — уточняйте у организатора)</div>':
    '(heurística de la app: paso 2.5/5 kg; formato del evento — LMS / Super Series / Worlds medley — consulta con el organizador)</div>',
  '<div class="meta"><b>Диагноз движений:</b>': '<div class="meta"><b>Diagnóstico de movimientos:</b>',
  '<div class="meta">Коррекция:': '<div class="meta">Corrección:',
  '<div class="meta">Спец-блок:': '<div class="meta">Bloque especial:',
  '<div class="meta">Движение:': '<div class="meta">Movimiento:',
  '<p class="meta">Скрининг, не диагноз. WR-ориентиры: IronMind/Armlifting USA; pinch-сек/CoC/Silver — внутренние ориентиры хаба; несверенные снаряды — факт без %.</p></body></html>':
    '<p class="meta">Cribado, no diagnóstico. Referencias WR: IronMind/Armlifting USA; pinch-sec/CoC/Silver — referencias internas del hub; implementos sin verificar — dato sin %.</p></body></html>',
  '<table><thead><tr><th>Снаряд</th><th>Замер</th><th>% WR/ориентира</th><th>Уровень</th><th>Попытки</th><th>Норма</th></tr></thead><tbody>':
    '<table><thead><tr><th>Implemento</th><th>Medición</th><th>% WR/referencia</th><th>Nivel</th><th>Intentos</th><th>Norma</th></tr></thead><tbody>',
  'Методика проекта: гибридная структура собрана из фаз ARM-планировщика и упражнений каталога; не медицинская норма и не клиническое исследование.':
    'Metodología del proyecto: la estructura híbrida se arma con fases del planificador ARM y ejercicios del catálogo; no es norma médica ni estudio clínico.',
  'Практика гибридной подготовки (стол + платформа/хват): тренировочные схемы на упражнениях каталога ARM; не медицинская норма и не клиническое исследование.':
    'Práctica de preparación híbrida (mesa + plataforma/agarre): esquemas de entrenamiento con ejercicios del catálogo ARM; no es norma médica ni estudio clínico.',
  'Стол — тяжёлая база': 'Mesa — base pesada',
  'Cup, пронация/супинация, тяга и молот в одном столе':
    'Cup, pronación/supinación, tirón y martillo en una misma mesa',
  'Стол — соревновательный акцент': 'Mesa — enfoque competitivo',
  'Тяжёлые cup/пронация/супинация и back pressure под старт':
    'Cup/pronación/supinación pesados y back pressure para el inicio',
  'Стол — техника': 'Mesa — técnica',
  'Cup, ротации, rising и radial в техническом режиме': 'Cup, rotaciones, rising y radial en modo técnico',
  'Стол — хук-акцент': 'Mesa — enfoque en gancho',
  'Cup, супинация и hook drag + молот': 'Cup, supinación y hook drag + martillo',
  'Стол — топролл-акцент': 'Mesa — enfoque en toproll',
  'Пронация, rising, back pressure и брахиорадиалис': 'Pronación, rising, back pressure y braquiorradial',
  'Стол — пресс-акцент': 'Mesa — enfoque en press',
  'Боковое ремнём и жимовая цепь + база кисти': 'Lateral con correa y cadena de empuje + base de muñeca',
  'Платформа — поддержка': 'Plataforma — soporte',
  'Fat bar, блины и предплечье без максимальных синглов': 'Fat bar, discos y antebrazo sin singles máximos',
  'Платформа — Apollon Axle': 'Plataforma — Apollon Axle',
  'Толстый гриф 2″ и щипок как вспомогательный хват-день': 'Barra gruesa de 2″ y pinza como día auxiliar de agarre',
  'Платформа — щипок': 'Plataforma — pinza',
  'Saxon bar, блины, палец и разгибатели': 'Saxon bar, discos, pulgar y extensores',
  'Платформа — дробление': 'Plataforma — aplastamiento',
  'CoC Gripper, CoC Trainer и предплечье': 'CoC Gripper, CoC Trainer y antebrazo',
  'Платформа — лёгкая поддержка': 'Plataforma — soporte ligero',
  'Fat Gripz, блины и предплечье в техническом объёме': 'Fat Gripz, discos y antebrazo en volumen técnico',
  'Поддержка — задняя цепь и плечо': 'Soporte — cadena posterior y hombro',
  'Тяга, разгибатели, бицепс, кор и немного бокового': 'Tirón, extensores, bíceps, core y algo de lateral',
  'База армрестлинга': 'Base de pulso',
  'Cup, пронация, rising и тяга в базовом объёме': 'Cup, pronación, rising y tirón en volumen base',
  'База — выносливость': 'Base — resistencia',
  'Высокоповторная ёмкость cup/ротаций/rising и тяги':
    'Capacidad de altas repeticiones de cup/rotaciones/rising y tirón',
  'Гибрид: стол + хват — база (6 нед)': 'Híbrido: mesa + agarre — base (6 semanas)',
  'Стол и платформа 50/50': 'Mesa y plataforma 50/50',
  гибрид: 'híbrido',
  стол: 'mesa',
  хват: 'agarre',
  армлифтинг: 'levantamiento de brazo',
  сила: 'fuerza',
  '6 недель': '6 semanas',
  'Равная база: 2 столовых дня, 1 платформенный и 1 поддерживающий':
    'Base equilibrada: 2 días de mesa, 1 de plataforma y 1 de soporte',
  'Гибрид: хук + поддержка хвата (8 нед)': 'Híbrido: gancho + soporte de agarre (8 semanas)',
  'Хук со страховкой хвата': 'Gancho con seguro de agarre',
  хук: 'gancho',
  '8 недель': '8 semanas',
  'Хук-стол + техника + платформенная поддержка и задняя цепь':
    'Mesa de gancho + técnica + soporte de plataforma y cadena posterior',
  'Гибрид: топролл + платформа (8 нед)': 'Híbrido: toproll + plataforma (8 semanas)',
  'Топролл и хват': 'Toproll y agarre',
  топролл: 'toproll',
  'Топролл-стол + техника + fat bar/блины + поддержка': 'Mesa de toproll + técnica + fat bar/discos + soporte',
  'Гибрид: пресс + щипок (6 нед)': 'Híbrido: press + pinza (6 semanas)',
  'Пресс и щипок': 'Press y pinza',
  пресс: 'press',
  щипок: 'pinza',
  масса: 'masa',
  'Боковое ремнём + Saxon-щипок + база стола; боковые сеты в пределах капа':
    'Lateral con correa + pinza Saxon + base de mesa; series laterales dentro del tope',
  'Гибрид: подводка к старту по армрестлингу (6 нед)': 'Híbrido: puesta a punto para competición de pulso (6 semanas)',
  'Пик с поддержкой хвата': 'Pico con soporte de agarre',
  '3 дня: соревновательный стол, техника и лёгкая платформенная поддержка':
    '3 días: mesa competitiva, técnica y soporte ligero de plataforma',
  'Гибрид: объём стола и хвата (8 нед, 5 дн)': 'Híbrido: volumen de mesa y agarre (8 semanas, 5 días)',
  'Гипертрофия + хват': 'Hipertrofia + agarre',
  '5 дней': '5 días',
  '5 дней: база стола, хук-акцент, техника, платформа и дробление':
    '5 días: base de mesa, enfoque en gancho, técnica, plataforma y aplastamiento',
  'Гибрид: выносливость стола и хвата (8 нед)': 'Híbrido: resistencia de mesa y agarre (8 semanas)',
  'Длинные матчи + хват': 'Combates largos + agarre',
  выносливость: 'resistencia',
  'Высокоповторная база стола + техника + лёгкая платформа + поддержка':
    'Base de mesa de altas repeticiones + técnica + plataforma ligera + soporte',
  'Гибрид: 12-недельный блок повышенного объёма': 'Híbrido: bloque de 12 semanas de volumen elevado',
  'Стол + Axle + CoC': 'Mesa + Axle + CoC',
  '12 недель': '12 semanas',
  '5 дней: 3 столовых + Axle и CoC, длинная периодизация на 12 недель':
    '5 días: 3 de mesa + Axle y CoC, periodización larga de 12 semanas',
  'Кардио 3–5 мин': 'Cardio 3–5 min',
  'лёгкое, до тепла': 'suave, hasta entrar en calor',
  'Плечи: махи + вращения + band traction': 'Hombros: balances + rotaciones + band traction',
  'Локти: сгибания/разгибания лёгкие': 'Codos: flexión/extensión suaves',
  'Кисти: вращения + сгибания/разгибания': 'Muñecas: rotaciones + flexión/extensión',
  'Пронация/супинация с резинкой': 'Pronación/supinación con goma',
  '2×15 каждая': '2×15 cada una',
  'Изометрия у стола 50%': 'Isometría en la mesa 50 %',
  '3×10с': '3×10 s',
  'Ready-go репетиция 30%': 'ensayo de ready-go al 30 %',
  '6×3с (только тайминг)': '6×3 s (solo timing)',
  'Стол: 12 мин + iso + 30% ready-go. Без борьбы на разминке.':
    'Mesa: 12 min + iso + 30 % ready-go. Sin lucha en el calentamiento.',
  '1 мин': '1 min',
  'Рабочий имплемент 50%': 'Implemento de trabajo 50 %',
  '2×8 легко': '2×8 suave',
  'Хват: rice-bucket + лёгкий имплемент, экстензоры в конце сессии.':
    'Agarre: rice bucket + implemento ligero, extensores al final de la sesión.',
  'Техника: 8 мин, затем 3–4 спец-дрилла перед базой (StrengthLog).':
    'Técnica: 8 min, luego 3–4 ejercicios especiales antes de la base (StrengthLog).',
  'Разминочные подходы первого упражнения': 'Series de calentamiento del primer ejercicio',
  '2–5 подходов (wrist curl — до 5)': '2–5 series (wrist curl — hasta 5)',
  'Тяж/памп: 10 мин + 2–5 разминочных подходов.': 'Pesado/bombeo: 10 min + 2–5 series de calentamiento.',
  'Пульс и суставы': 'Pulso y articulaciones',
  'Локоть и кисть': 'Codo y muñeca',
  'Готовность: пронация/супинация': 'Preparación: pronación/supinación',
  'Хват-активация: rice-bucket': 'Activación de agarre: rice bucket',
  'Готовность хвата: имплемент 50%': 'Preparación del agarre: implemento 50 %',
  'Подготовка к столу: изометрия': 'Preparación para la mesa: isometría',
  'Готовность: ready-go 30%': 'Preparación: ready-go 30 %',
  'Кисть и локоть': 'Muñeca y codo',
  'Разминочные подходы': 'Series de calentamiento',
  '{0} Фазы — практика/эвристика по шагам протокола разминки; не медицинская рекомендация.':
    '{0} Fases — práctica/heurística según los pasos del protocolo de calentamiento; no es recomendación médica.',
  'Лёгкое кардио 2–3 мин': 'Cardio suave 2–3 min',
  'до снижения пульса': 'hasta bajar el pulso',
  'Статика: сгибатели предплечья': 'Estática: flexores del antebrazo',
  '20–30 с (практика)': '20–30 s (práctica)',
  'Статика: разгибатели предплечья': 'Estática: extensores del antebrazo',
  'Мобильность кисти + пронация/супинация': 'Movilidad de muñeca + pronación/supinación',
  '2×10 плавно': '2×10 suave',
  'Грудной отдел / широчайшие': 'Columna torácica / dorsales',
  '2×20–30 с': '2×20–30 s',
  Дыхание: 'Respiración',
  '5–6 медленных циклов': '5–6 ciclos lentos',
  'Практика/эвристика (StrengthLog/GoldenGrip-линия arm-warmup): без боли, не медицинская рекомендация.':
    'Práctica/heurística (línea StrengthLog/GoldenGrip de arm-warmup): sin dolor, no es recomendación médica.',
  '{0} Экстензоры предплечья — в конце сессии (практика arm-warmup).':
    '{0} Extensores del antebrazo — al final de la sesión (práctica de arm-warmup).',
  'Кисть: сгибание/разгибание ROM (≥80°/≥70°)': 'Muñeca: flexión/extensión ROM (≥80°/≥70°)',
  '2×10 плавно, без боли': '2×10 suave, sin dolor',
  'Cup/rising лёгкий объём': 'Cup/rising volumen ligero',
  'Пронация/супинация ROM (≥80°/≥80°)': 'Pronación/supinación ROM (≥80°/≥80°)',
  'Pron/sup баланс': 'Equilibrio pron/sup',
  '2×15 легко, без боли': '2×15 suave, sin dolor',
  'Изометрия лёгкая': 'Isometría ligera',
  '2×10 с, RPE≤6': '2×10 s, RPE≤6',
  'Локоть: полное разгибание ROM (без боли)': 'Codo: extensión completa ROM (sin dolor)',
  'Общая мобилити-практика (критерии arm-mobility.engine.ts + разминка); без боли, не медицинская рекомендация.':
    'Práctica general de movilidad (criterios de arm-mobility.engine.ts + calentamiento); sin dolor, no es recomendación médica.',
  'Мобилити-практика по фокусу [{0}] (критерии arm-mobility.engine.ts + разминка); без боли, не медицинская рекомендация.':
    'Práctica de movilidad por enfoque [{0}] (criterios de arm-mobility.engine.ts + calentamiento); sin dolor, no es recomendación médica.',
  'Стол-готовность 6 мин: band traction, кисть, пронация/супинация, изометрия у стола 50% и 30% ready-go — по протоколу разминки у стола; без борьбы, практика/эвристика, не медицинская рекомендация.':
    'Preparación para mesa 6 min: band traction, muñeca, pronación/supinación, isometría en la mesa 50 % y 30 % ready-go — según el protocolo de calentamiento en mesa; sin lucha, práctica/heurística, no es recomendación médica.',
  сжатие: 'compresión',
  поддержка: 'soporte',
  'открытая кисть': 'mano abierta',
  кисть: 'muñeca',
  'Объём сжатия: CoC рабочий 4×5–7 RPE8 + эспандеры': 'Volumen de aplastamiento: CoC trabajo 4×5–7 RPE8 + grippers',
  'Поддержка: RT/Axle 5×3 тяжело + фермерская ходьба 3×40 фт':
    'Soporte: RT/Axle 5×3 pesado + paseo del granjero 3×40 ft',
  'Щипок: Saxon/блок 4×5 + удержания на Hub': 'Pinza: Saxon/bloque 4×5 + sostenes en Hub',
  'Открытая кисть: удержания на толстом грифе 4×20–30с + висы на полотенце':
    'Mano abierta: sostenes en barra gruesa 4×20–30 s + colgadas en toalla',
  'Кисть: пронация/супинация + локтевая/лучевая 3×12–15': 'Muñeca: pronación/supinación + cubital/radial 3×12–15',
  'Повтор сжатия: пережим + негативы': 'Repetición de aplastamiento: sobreapriete + negativas',
  'День медли: по одному топ-подходу на домен RPE9': 'Día de medley: una serie top por dominio RPE9',
  'Щипок + восстановление: перенос блинов 3×40 фт + ведро с рисом 5 мин':
    'Pinza + recuperación: transporte de discos 3×40 ft + cubo de arroz 5 min',
  'Объём поддержки + изометрическое сжатие: удержания на толстом грифе 4×30с + удержание RT 3×10–15с':
    'Volumen de soporte + aplastamiento isométrico: sostenes en barra gruesa 4×30 s + sostén de RT 3×10–15 s',
  'Щипок + разгибание кисти: удержания на время 4×15–20с + обратные сгибания 3×15':
    'Pinza + extensión de muñeca: sostenes por tiempo 4×15–20 s + curl inverso 3×15',
  'Кисть + массаж: вращения 3 круга + контраст/массаж': 'Muñeca + masaje: rotaciones 3 rondas + contraste/masaje',
  'Поддержка легко + эспандеры 3×25': 'Soporte ligero + grippers 3×25',
  'Отдых вечером: только массаж/сон (пред-пик)': 'Descanso por la noche: solo masaje/sueño (pre-pico)',
  'Отдых вечером: полный отдых перед откатом': 'Descanso por la noche: descanso total antes de la descarga',
  'Откат 7–10 дней: хват 1–2×/нед на базу/ниже, без частоты и негативов; сон/магний/массаж.':
    'Descarga 7–10 días: agarre 1–2×/semana a base o menos, sin frecuencia ni negativas; sueño/magnesio/masaje.',
  'Ретест тех же метрик (сведения/удержание/перенос) на 10–14 день — фиксирует, какой домен откликнулся.':
    'Retest de las mismas métricas (aducción/sostén/transferencia) en el día 10–14 — registra qué dominio respondió.',
  'ФОР-7 ({0} — специализация, остальное поддержка): 11 сессий утро/вечер, затем откат. Только продвинутый/на курсе с чистыми ЦНС/сухожилиями.':
    'FOR-7 ({0} — especialización, el resto soporte): 11 sesiones mañana/noche, luego descarga. Solo avanzado/en ciclo con CNS/tendones limpios.',
  'ФОР только продвинутый/на курсе (нагрузка 11 сессий/нед).':
    'FOR solo avanzado/en ciclo (carga de 11 sesiones/semana).',
  'ЦНС: 2+ тяжёлых за 7 дней — сначала откат, потом ФОР.':
    'CNS: 2+ sesiones pesadas en 7 días — primero descarga, luego FOR.',
  'Сухожилия: перегруз (>18 сетов/нед) — ФОР запрещён до нормализации.':
    'Tendones: sobrecarga (>18 series/semana) — FOR prohibido hasta normalizar.',
  'Ось: высокий риск (флагов: {0}): боковое давление — только техника/изометрия, максимум запрещён.':
    'Eje: riesgo alto (banderas: {0}): presión lateral — solo técnica/isometría, máximo prohibido.',
  'PRO-5 безопасность: ось — высокий риск, боковое давление переведено в технику (процедура без лифта).':
    'PRO-5 seguridad: eje — riesgo alto, presión lateral convertida en técnica (procedimiento sin levantamiento).',
  'Ось: риск осторожный (флагов: {0}): держать локоть-якорь, боковое без максимума.':
    'Eje: riesgo con precaución (banderas: {0}): mantener el codo anclado, lateral sin máximo.',
  'Холод без разминки: блок 10–15 мин (кисть/локоть/плечо) обязателен перед столом.':
    'En frío sin calentamiento: bloque de 10–15 min (muñeca/codo/hombro) obligatorio antes de la mesa.',
  'PRO-5 безопасность: блок разминки назначен (холод/без разминки).':
    'PRO-5 seguridad: bloque de calentamiento asignado (frío/sin calentamiento).',
  'PRO-5 безопасность: боль локтя ≥3 — hook RIR+1 + эксцентрик сгибателей-пронаторов (практика; при острой боли — к врачу).':
    'PRO-5 seguridad: dolor de codo ≥3 — hook RIR+1 + excéntrico de flexores-pronadores (práctica; con dolor agudo — al médico).',
  'Медиальный локоть: hook-объём урезан, добавить эксцентрик сгибателей-пронаторов 3×12 (практика).':
    'Codo medial: volumen de hook recortado, añadir excéntrico de flexores-pronadores 3×12 (práctica).',
  'PRO-5 безопасность: защита + старт ≤2 нед — стресс-синглы 100–125% запрещены (только тяжёлая неделя).':
    'PRO-5 seguridad: defensa + competición ≤2 semanas — singles de estrés 100–125 % prohibidos (solo semana pesada).',
  'Н{0}: hook-объём {1} > капа {2} — перегруз сгибателей-пронаторов (Melkonyan 2026, PMID 42741895; кап 12 — практика/эвристика клуба), часть перенести в toproll.':
    'S{0}: volumen de hook {1} > tope {2} — sobrecarga de flexores-pronadores (Melkonyan 2026, PMID 42741895; tope 12 — práctica/heurística del club), trasladar parte a toproll.',
  'Эксцентрик сгибателей-пронаторов (гантель/резина)': 'Excéntrico de flexores-pronadores (mancuerna/goma)',
  'Медленное опускание 4с + пауза; при острой боли — к врачу, не в план.':
    'Descenso lento 4 s + pausa; con dolor agudo — al médico, no al plan.',
  '⚠ {0} — нед {1} делод/тейпер/пик, пропуск': '⚠ {0} — semana {1} descarga/taper/pico, omitido',
  '⚠ {0} — нет биомеханики': '⚠ {0} — sin biomecánica',
  'база точки': 'base del punto',
  '⊘ {0} → {1} уже есть в {2} (нед {3})': '⊘ {0} → {1} ya está en {2} (semana {3})',
  '⚠ {0} — нет доступной коррекции (все дубли, нед {1})':
    '⚠ {0} — sin corrección disponible (todos duplicados, semana {1})',
  '⊘ {0} → {1}: мышца закрыта травмой ({2})': '⊘ {0} → {1}: músculo excluido por lesión ({2})',
  '⊘ {0} → {1}: ограничение мобильности {2}': '⊘ {0} → {1}: restricción de movilidad {2}',
  '⚠ {0} → {1}: объём ×{2} (травма) {3}→{4}': '⚠ {0} → {1}: volumen ×{2} (lesión) {3}→{4}',
  '⊘ {0} → {1} превысит Budget {2} (нед {3}: сейчас {4}+{5})':
    '⊘ {0} → {1} superaría el presupuesto {2} (semana {3}: ahora {4}+{5})',
  '⊘ {0} → {1} humerus cap (нед {2}: side {3}, места нет)':
    '⊘ {0} → {1} tope de húmero (semana {2}: side {3}, no hay espacio)',
  '⚠ {0} → {1}: side-добавка урезана {2}→{3} (кап/остаток)':
    '⚠ {0} → {1}: añadido de side recortado {2}→{3} (tope/resto)',
  '⊘ {0} → {1} conditioning cap {2} (нед {3}: {4}+{5})':
    '⊘ {0} → {1} tope de acondicionamiento {2} (semana {3}: {4}+{5})',
  '⊘ {0} → {1} сессия {2} переполнена (8, нед {3})': '⊘ {0} → {1} sesión {2} llena (8, semana {3})',
  '⊘ {0} переполнено (нед {1})': '⊘ {0} desbordado (semana {1})',
  'Коррекция мёртвой точки: {0}…': 'Corrección del punto muerto: {0}…',
  '⚠ {0}: сессия {1} нед {2} — {3} сетов > потолка {4} (коррекция добавлена осознанно)':
    '⚠ {0}: sesión {1} semana {2} — {3} series > techo {4} (corrección añadida a propósito)',
  '✓ {0} → {1} в {2} {3}×{4} @{5}%{6} (нед {7})': '✓ {0} → {1} en {2} {3}×{4} @{5} %{6} (semana {7})',
  'Арм-диагностика: инъецировано {0} коррекций ({1})': 'Diagnóstico ARM: inyectadas {0} correcciones ({1})',
  'Н{0}: {1}': 'S{0}: {1}',
  '⚠ нед {0}: после ребаланса остался effective-перегруз — {1} (эффективный объём/кап)':
    '⚠ semana {0}: tras el rebalanceo quedó sobrecarga efectiva — {1} (volumen efectivo/tope)',
  '🧪 Тест: записать фактический вес/время — это калибровка workMax.':
    '🧪 Test: registrar peso/tiempo real — es la calibración de workMax.',
  'Тест: Rolling Thunder — сингл': 'Test: Rolling Thunder — single',
  'Тест: Apollon Axle — сингл': 'Test: Apollon Axle — single',
  'Тест: щипок — холд': 'Test: pinza — sostén',
  'Тест: CoC — сингл': 'Test: CoC — single',
  'Тест: боковое — холд': 'Test: lateral — sostén',
  'Тест: пронация — холд': 'Test: pronación — sostén',
  'Тест: сгибание кисти 5ПМ': 'Test: flexión de muñeca 5RM',
  'Тест: долгая схватка — 3×20 с изометрия': 'Test: combate largo — 3×20 s isometría',
  '🧪 Энда-тест (практика, не валидирован): 3×20 с изометрия в рабочей позиции — записать вес/время.':
    '🧪 Test de resistencia (práctica, no validado): 3×20 s isometría en la posición de trabajo — registrar peso/tiempo.',
  '🧪 Тест Н{0}: рабочей недели рядом нет — тест не вставлен.':
    '🧪 Test S{0}: no hay semana de trabajo cerca — test no insertado.',
  '🧪 Тест Н{0}: пропущено — {1}.': '🧪 Test S{0}: omitido — {1}.',
  '🧪 Тест: замеры для калибровки workMax (малый объём, не до отказа).':
    '🧪 Test: mediciones para calibrar workMax (volumen bajo, no al fallo).',
  '{0}🧪 Тестовая неделя: {1} — запишите факт для калибровки.':
    '{0}🧪 Semana de test: {1} — registra el dato real para la calibración.',
  '🧪 Тест Н{0}: {1} замера (сессия Test).': '🧪 Test S{0}: {1} mediciones (sesión Test).',
  '🧪 Тест Н{0}: MRV/лимит не позволяют — тест не вставлен.':
    '🧪 Test S{0}: MRV/límite no lo permiten — test no insertado.',
  'Цикл лёг 1-в-1': 'Ciclo encaja 1 a 1',
  '{0}: {1} нед → {2} нед — без изменений.': '{0}: {1} semanas → {2} semanas — sin cambios.',
  'Растянуть цикл?': '¿Estirar el ciclo?',
  'Было: {0} {1} нед.': 'Antes: {0} {1} semanas.',
  'Станет: {0} нед (финал повторяется последними фазами, объём ×0.9).':
    'Quedará: {0} semanas (el final se repite con las últimas fases, volumen ×0.9).',
  'Без согласия — generic-фазы, цикл не применяется.': 'Sin consentimiento — fases genéricas, el ciclo no se aplica.',
  'Сжать цикл?': '¿Comprimir el ciclo?',
  'Станет: {0} нед (середина вырезается, пик и делоад сохраняются).':
    'Quedará: {0} semanas (se recorta el medio, pico y descarga se conservan).',
  'Без согласия — пропущен': 'Sin consentimiento — omitido',
  '{0} не лёг на {1} нед без согласия — построен generic.':
    '{0} no encajó en {1} semanas sin consentimiento — se construyó generic.',
  'Н{0}: без делоада {1} нед подряд (каденс {2}) — вставить разгрузку.':
    'S{0}: {1} semanas seguidas sin descarga (cadencia {2}) — insertar descarga.',
  'Межсезонье: containment и целостность кисти, RIR+1, бережное отношение к сухожилиям.':
    'Pretemporada: containment e integridad de la muñeca, RIR+1, cuidado de los tendones.',
  'Сила/мощность: интенсивность растёт, объём держится.':
    'Fuerza/potencia: la intensidad sube, el volumen se mantiene.',
  'Пик: −40% объёма, без максимума до старта.': 'Pico: −40 % de volumen, sin máximo hasta la competición.',
  'Table-Ready делоад: 60% объёма, RIR+1, без максимума': 'Descarga Table-Ready: 60 % de volumen, RIR+1, sin máximo',
  'Table-Ready пик: 60% объёма, RIR+2, только техника': 'Pico Table-Ready: 60 % de volumen, RIR+2, solo técnica',
  'CoC делоад: 60% объёма, RIR+2, без max/негативов (W4/W8)':
    'Descarga CoC: 60 % de volumen, RIR+2, sin max/negativas (W4/W8)',
  'Toproll-тейпер: 70% объёма (−30% день 2), RIR+1': 'Taper Toproll: 70 % de volumen (−30 % día 2), RIR+1',
  'Toproll-тейпер-2: 70% (−30% день 2)': 'Taper Toproll 2: 70 % (−30 % día 2)',
  'Toproll-тейпер-1: 90% (−10% день 1)': 'Taper Toproll 1: 90 % (−10 % día 1)',
  'Toproll-тейпер-0: 95%, ранняя разгрузка': 'Taper Toproll 0: 95 %, descarga temprana',
  'Пик: 45% объёма, RIR+2, техника+изометрия': 'Pico: 45 % de volumen, RIR+2, técnica+isometría',
  'Тейпер-1: 65% объёма, RIR+1, side −50%': 'Taper 1: 65 % de volumen, RIR+1, side −50 %',
  'Пик: 45% объёма, RIR+2, только техника': 'Pico: 45 % de volumen, RIR+2, solo técnica',
  'Тейпер-1: 85% объёма': 'Taper 1: 85 % de volumen',
  'Тейпер-2: 65% объёма, side −50%': 'Taper 2: 65 % de volumen, side −50 %',
  'Пик: 45% объёма, RIR+2': 'Pico: 45 % de volumen, RIR+2',
  'Тейпер-0: 90%': 'Taper 0: 90 %',
  'Тейпер-1: 85%': 'Taper 1: 85 %',
  'Тейпер-2: 65%': 'Taper 2: 65 %',
  'Пик: 45%': 'Pico: 45 %',
  'Носимое влияет на оценку готовности/восстановления (эвристика BB-движка); данные локальны.':
    'El wearable influye en la evaluación de preparación/recuperación (heurística del motor BB); los datos son locales.',
  'Данные носимого устарели — в готовность не включены.':
    'Los datos del wearable están obsoletos — no incluidos en la preparación.',
  'HRV {0} мс': 'HRV {0} ms',
  'пульс покоя {0}': 'pulso en reposo {0}',
  'сон {0} ч': 'sueño {0} h',
  'дата {0}': 'fecha {0}',
  'источник {0}': 'fuente {0}',
  'фактор восстановления {0}': 'factor de recuperación {0}',
  'Пустой текст: вставьте CSV или JSON с полями date, hrv, rhr, sleep.':
    'Texto vacío: pega CSV o JSON con los campos date, hrv, rhr, sleep.',
  'Не удалось распознать метрики HRV / пульс покоя / сон — нужен CSV (date,hrv,rhr,sleep,steps) или JSON.':
    'No se pudieron reconocer las métricas de HRV / pulso en reposo / sueño — se necesita CSV (date,hrv,rhr,sleep,steps) o JSON.',
  'Ошибка разбора импорта носимого.': 'Error al analizar la importación del wearable.',
  '{0}: антагонисты — wrist_ext {1} <2 при flex {2} (нужно 2–3×12–15 лёгко, локоть).':
    '{0}: antagonistas — wrist_ext {1} <2 frente a flex {2} (hacen falta 2–3×12–15 suave, codo).',
  '{0}: антагонисты — sup {1} <2 при pron {2} (баланс pron/sup, иначе UCL).':
    '{0}: antagonistas — sup {1} <2 frente a pron {2} (equilibrio pron/sup, si no UCL).',
  '{0}: антагонисты — разгибатели пальцев {1} <2 при сгибателях {2} (резина-разведения 3×20–25).':
    '{0}: antagonistas — extensores de los dedos {1} <2 frente a flexores {2} (aperturas con goma 3×20–25).',
  '{0}: антагонисты закрыты (ext/sup/fingers).': '{0}: antagonistas cubiertos (ext/sup/fingers).',
  '{0}: добрать антагонист-блоки лёгко 12–20, RIR≥2 (пробелов: {1}).':
    '{0}: completar bloques antagonistas suave 12–20, RIR≥2 (huecos: {1}).',
  'нет веса': 'sin peso',
  '{0} кг × {1} с → {2} кг (оценка)': '{0} kg × {1} s → {2} kg (estimación)',
  '{0} кг × {1} повт. (RIR {2}) → {3} кг (Epley, оценка)': '{0} kg × {1} reps (RIR {2}) → {3} kg (Epley, estimación)',
  'не удалось оценить e1RM': 'no se pudo estimar el e1RM',
  'Реальные веса: перекалибровано упражнений — {0} (источник: факт, оценка e1RM; не замер 1ПМ).':
    'Pesos reales: ejercicios recalibrados — {0} (fuente: dato real, estimación e1RM; no medición de 1RM).',
  'Реальные веса: подходящих фактов нет — workMax не изменён.':
    'Pesos reales: no hay datos reales adecuados — workMax sin cambios.',
  'Нет L/R данных — симметричный план.': 'Sin datos L/R — plan simétrico.',
  'Асимметрия {0}% <7% — допуск, симметрия.': 'Asimetría {0} % <7 % — tolerancia, simetría.',
  'Асимметрия {0}% ≥12% CRITICAL: слабая ({1}) +25% {2} 2×/нед, сильная maintenance {3} (сумма {4}{5} MRV {6}{7}).':
    'Asimetría {0} % ≥12 % CRITICAL: débil ({1}) +25 % {2} 2×/semana, fuerte maintenance {3} (suma {4}{5} MRV {6}{7}).',
  'Асимметрия {0}% ≥7%: слабая ({1}) +15% {2} 1×/нед добивка.':
    'Asimetría {0} % ≥7 %: débil ({1}) +15 % {2} 1×/semana remate.',
  'Reverse-grip лучше — драйвер кисть: high-rep cup/rising 12-20, RIR≥2':
    'Reverse-grip mejor — el impulsor es la muñeca: high-rep cup/rising 12-20, RIR≥2',
  'Без изменений — драйвер предплечье/локоть: pron/sup баланс + изометрия':
    'Sin cambios — el impulsor es antebrazo/codo: equilibrio pron/sup + isometría',
  'fatigue: −1 сет, RIR+1, −5п.п.': 'fatigue: −1 serie, RIR+1, −5 p.p.',
  'mobility: high-rep, RIR≥2, −5п.п.': 'mobility: high-rep, RIR≥2, −5 p.p.',
  'strength: 5×5, +5п.п. (кап 85%)': 'strength: 5×5, +5 p.p. (tope 85%)',
  'холд {0}с': 'sostén {0}s',
  'he_arm_plan_variants: не удалось синхронизировать v2/legacy варианты':
    'he_arm_plan_variants: no se pudieron sincronizar las variantes v2/legacy',
  'Н{0} {1}: sets={2}, workSets={3}': 'S{0} {1}: sets={2}, workSets={3}',
};

export default DICT;
