/** ARM ES словарь — партиция ui-10 (хаб ARM-диагностики ArmDiagnosticsHub: согласие, журнал плана, рекомендации, носимые, болевой монитор). Ключ: точная русская строка, значение: перевод. */
const DICT: Record<string, string> = {
  'план не распознан': 'plan no reconocido',
  '{0} нед': '{0} sem',
  '{0} КБ': '{0} KB',
  'битый JSON': 'JSON dañado',
  норма: 'normal',
  осторожно: 'precaución',
  разгрузка: 'descarga',
  'стоп-нагрузка': 'parada de carga',
  'нагрузка (ACWR)': 'carga (ACWR)',
  'монитор боли': 'monitor de dolor',
  'оценка плана': 'evaluación del plan',
  готовность: 'preparación',
  рекомендации: 'recomendaciones',
  'обратная связь по подходам': 'comentarios por series',
  'WAF (приблизительно)': 'WAF (aprox.)',
  'WAF (допуск)': 'WAF (elegibilidad)',
  'WAF (несколько попыток)': 'WAF (varios intentos)',
  'Согласие ARM отозвано — health-данные не сохранены (работаем в памяти)':
    'Consentimiento ARM revocado — datos de salud no guardados (trabajando en memoria)',
  '🗑 Сохранённые замеры удалены — согласие отозвано': '🗑 Mediciones guardadas eliminadas — consentimiento revocado',
  'Инъекция использует health-данные — включите согласие ARM':
    'La inyección usa datos de salud — activa el consentimiento ARM',
  'Выбери 1-3 мёртвые точки — нечего вставлять': 'Elige 1-3 puntos débiles — nada que insertar',
  'Нет плана арм — собери в Арм-конструкторе, потом вставляй':
    'No hay plan ARM — créalo en el Constructor ARM y luego inserta',
  'План в хранилище битый — пересобери': 'El plan guardado está dañado — vuelve a crearlo',
  'План не распознан — пересобери': 'Plan no reconocido — vuelve a crearlo',
  '⊘ Не вставлено (скипов: {0} — бюджет/дубли/humerus/травма-мобильность)':
    '⊘ No insertado (omitidos: {0} — presupuesto/duplicados/húmero/lesión-movilidad)',
  'Арм-диагностика P0: инъекция ({0})': 'Diagnóstico ARM P0: inyección ({0})',
  'Не удалось записать план (хранилище недоступно/переполнено)':
    'No se pudo guardar el plan (almacenamiento no disponible/lleno)',
  '✓ Вставлено коррекций: {0} (нед: {1}){2}': '✓ Correcciones insertadas: {0} (sem: {1}){2}',
  '↩ План восстановлен до инъекции': '↩ Plan restaurado antes de la inyección',
  '⚠ Не удалось восстановить план: снимков нет': '⚠ No se pudo restaurar el plan: no hay instantáneas',
  '⚠ Не удалось записать план (хранилище недоступно/переполнено)':
    '⚠ No se pudo guardar el plan (almacenamiento no disponible/lleno)',
  '↩ План восстановлен из журнала': '↩ Plan restaurado desde el historial',
  '⚠ Не удалось восстановить снимок плана': '⚠ No se pudo restaurar la instantánea del plan',
  '↩ План восстановлен из журнала (снимок {0})': '↩ Plan restaurado desde el historial (instantánea {0})',
  'Нет согласия на хранение замеров — экспорт недоступен':
    'Sin consentimiento para guardar mediciones — exportación no disponible',
  '⚠ HTML не собран — проверь замеры': '⚠ HTML no generado — revisa las mediciones',
  '⚠ CSV не собран — проверь замеры': '⚠ CSV no generado — revisa las mediciones',
  '⚠ Нет арм-плана — сначала собери в Арм-конструкторе': '⚠ No hay plan ARM — créalo primero en el Constructor ARM',
  '⛔ Экспорт заблокирован: {0}': '⛔ Exportación bloqueada: {0}',
  '⚠ Не удалось создать календарь .ics': '⚠ No se pudo crear el calendario .ics',
  'Взяты первые 3 ({0}) — {1} вне топ-3: убери одну точку, чтобы добавить':
    'Tomados los primeros 3 ({0}) — {1} fuera del top 3: quita un punto para añadirlo',
  'Нет согласия на хранение замеров — передача в конструктор недоступна':
    'Sin consentimiento para guardar mediciones — transferencia al Constructor no disponible',
  'Слабые зоны не выявлены — выбери мёртвые точки или провалы/4 теста силы':
    'No se detectaron zonas débiles — elige puntos débiles o fallos/4 pruebas de fuerza',
  'Арм диагностика: {0}': 'Diagnóstico ARM: {0}',
  '✓ Применено в Арм-конструктор: {0} {1}': '✓ Aplicado al Constructor ARM: {0} {1}',
  'Согласие ARM отозвано — история замеров не сохранена':
    'Consentimiento ARM revocado — historial de mediciones no guardado',
  'Без согласия история замеров не сохраняется — включите согласие выше':
    'Sin consentimiento no se guarda el historial de mediciones — activa el consentimiento arriba',
  'Заполни 4 теста: кг и мс': 'Completa 4 pruebas: kg y ms',
  '✓ Сохранено {0} в историю (avg/max/min график)': '✓ Guardado {0} en el historial (gráfico avg/max/min)',
  'Взяты первые 3 — вне топ-3: {0} (убери точку, чтобы добавить)':
    'Tomados los primeros 3 — fuera del top 3: {0} (quita un punto para añadirlo)',
  'Согласие ARM отозвано — история L/R не сохранена': 'Consentimiento ARM revocado — historial L/R no guardado',
  'Без согласия история L/R не сохраняется — включите согласие выше':
    'Sin consentimiento no se guarda el historial L/R — activa el consentimiento arriba',
  'Импорт носимого доступен только при включённом согласии ARM':
    'La importación de wearable solo está disponible con el consentimiento ARM activado',
  'Вставьте CSV или JSON носимого (date,hrv,rhr,sleep,steps)':
    'Pega CSV o JSON del wearable (date,hrv,rhr,sleep,steps)',
  'Не удалось распознать данные носимого': 'No se pudieron reconocer los datos del wearable',
  'Не удалось сохранить данные носимого (хранилище недоступно/переполнено)':
    'No se pudieron guardar los datos del wearable (almacenamiento no disponible/lleno)',
  '{0}; часть дней могла остаться в истории': '{0}; algunos días podrían quedar en el historial',
  'Импортировано: дней {0} · дата {1} · источник {2}': 'Importado: días {0} · fecha {1} · origen {2}',
  '✓ Мобильность → профиль': '✓ Movilidad → perfil',
  'Мобильность не записана: включите согласие ARM': 'Movilidad no guardada: activa el consentimiento ARM',
  '⚠ Мобильность не сохранена (ошибка хранилища)': '⚠ Movilidad no guardada (error de almacenamiento)',
  '🔒 Замеры и тестовые данные (RT/Axle/pinch, TIQ, матчап) сохраняются только на этом устройстве.':
    '🔒 Las mediciones y datos de prueba (RT/Axle/pinch, TIQ, matchup) se guardan solo en este dispositivo.',
  'Замеры и тестовые данные (RT/Axle/pinch, TIQ, матчап) хранятся локально только с согласия. Пока его нет, хаб работает, но ничего не записывает.':
    'Las mediciones y datos de prueba (RT/Axle/pinch, TIQ, matchup) se guardan localmente solo con consentimiento. Mientras tanto, el hub funciona pero no registra nada.',
  'Старые скрытые замеры будут удалены при включении согласия':
    'Las mediciones ocultas antiguas se eliminarán al activar el consentimiento',
  'Согласие на хранение замеров': 'Consentimiento para guardar mediciones',
  '✓ Согласие дано — выключить': '✓ Consentimiento otorgado — desactivar',
  'Дать согласие на локальное хранение': 'Dar consentimiento para almacenamiento local',
  'Удалить сохранённые замеры': 'Eliminar mediciones guardadas',
  'Применить в Арм-конструктор': 'Aplicar en Constructor de Brazo',
  '→ Применить': '→ Aplicar',
  '🗂 Журнал плана': '🗂 Historial del plan',
  'снимков: {0}': 'instantáneas: {0}',
  пусто: 'vacío',
  'Пока пусто: снимок текущего плана сохраняется перед инъекцией коррекций и откатом.':
    'Vacío por ahora: se guarda una instantánea del plan actual antes de la inyección de correcciones y la reversión.',
  Снимок: 'Instantánea',
  Откатить: 'Revertir',
  '🧭 Что делать дальше': '🧭 Qué hacer ahora',
  'Готовность учитывает носимое': 'La preparación incluye datos del wearable',
  ': сон {0} ч': ': sueño {0} h',
  '{0}HRV {1} мс': '{0}HRV {1} ms',
  '📋 Рекомендации ARM': '📋 Recomendaciones ARM',
  'нет пунктов': 'sin elementos',
  'Пока нет рекомендаций: сигналов недостаточно — заполните дневник и замеры.':
    'Aún no hay recomendaciones: no hay señales suficientes — completa el diario y las mediciones.',
  'источник:': 'origen:',
  '⌚ Носимые (HRV/сон)': '⌚ Wearables (HRV/sueño)',
  'нужно согласие': 'requiere consentimiento',
  'нет данных': 'sin datos',
  устарели: 'desactualizados',
  'фактор {0}': 'factor {0}',
  'есть данные': 'datos disponibles',
  'Нужно согласие на локальное хранение замеров: данные носимого (HRV/сон) — health-данные и без согласия не читаются.':
    'Se requiere consentimiento para el almacenamiento local de mediciones: los datos del wearable (HRV/sueño) son datos de salud y no se leen sin consentimiento.',
  'Нет данных носимого — импорт из Health Connect/Apple Health/Garmin в профиле (Huawei Health — через Health Connect; CSV/JSON с выбором источника «Huawei Health» — в блоке синхронизации BB)':
    'Sin datos del wearable — importa desde Health Connect/Apple Health/Garmin en el perfil (Huawei Health vía Health Connect; CSV/JSON con origen «Huawei Health» en el bloque de sincronización BB)',
  '📥 Импорт': '📥 Importar',
  'CSV или JSON носимого (date,hrv,rhr,sleep,steps)': 'CSV o JSON del wearable (date,hrv,rhr,sleep,steps)',
  'Импорт данных носимого (CSV или JSON)': 'Importar datos del wearable (CSV o JSON)',
  '⌚ Импортировать носимые': '⌚ Importar wearables',
  'Данные носимого — общий локальный ключ ARM и ББ; импорт и показ в ARM — только при согласии ARM (ББ читает тот же ключ по своим правилам)':
    'Los datos del wearable usan una clave local compartida entre ARM y BB; la importación y visualización en ARM solo con consentimiento ARM (BB lee la misma clave con sus propias reglas)',
  '🩹 Болевой монитор 24/48ч': '🩹 Monitor de dolor 24/48 h',
  'Боль до / во время / на следующее утро (0–10). Практика/эвристика, не диагноз; при острой боли — к врачу.':
    'Dolor antes / durante / a la mañana siguiente (0–10). Práctica/heurística, no es diagnóstico; con dolor agudo, consulta a un médico.',
  'Боль до тренировки, 0–10': 'Dolor antes del entrenamiento, 0–10',
  'Боль во время, 0–10': 'Dolor durante, 0–10',
  'Боль на следующее утро, 0–10': 'Dolor a la mañana siguiente, 0–10',
  'День замера': 'Día de medición',
  Тренировка: 'Entrenamiento',
  Отдых: 'Descanso',
  'Ночная боль': 'Dolor nocturno',
  'Резкая боль': 'Dolor agudo',
  'норма — можно': 'normal — puedes entrenar',
  'осторожно — удержать': 'precaución — contener',
  'разгрузка — снизить': 'descarga — reducir',
  'Заполните поля — оценка по протоколу 24/48ч (практика/не диагноз)':
    'Completa los campos — evaluación según protocolo 24/48 h (práctica/no diagnóstico)',
  'Можно тренироваться: да · {0}': 'Puedes entrenar: sí · {0}',
  'Можно тренироваться: нет · {0}': 'Puedes entrenar: no · {0}',
  ' · 🔴 side gated: только ремень/изометрия': ' · 🔴 side gated: solo correa/isometría',
  в: 'en',
  проба: 'prueba',
  пробы: 'pruebas',
  проб: 'pruebas',
  коррекция: 'corrección',
  коррекции: 'correcciones',
  коррекций: 'correcciones',
  пункт: 'elemento',
  пункта: 'elementos',
  пунктов: 'elementos',
  ' · есть стоп': ' · hay paradas',
  ' · есть предупреждения': ' · hay advertencias',
  'Боль-мониторинг ARM': 'Monitorización de dolor ARM',
  'Нет плана ARM — соберите мезоцикл в Арм-конструкторе: появятся оценка плана, объём/сухожилия и подсказки по слабым точкам.':
    'Sin plan ARM — monta un mesociclo en el Arm Builder: aparecerán la evaluación del plan, volumen/tendones y pistas de puntos débiles.',
};

export default DICT;
